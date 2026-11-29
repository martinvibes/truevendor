/**
 * ProtectedPay end to end against a local fork of QIE Mainnet and a running web server, through
 * the real QUSDC, QIEDEX router and QIE Oracle. Same setup as e2e.fork.test.ts:
 *
 *   anvil --fork-url https://rpc1mainnet.qie.digital --chain-id 1990
 *   ./scripts/fork-setup.sh            # deploys, points anish.qie at the test seller, funds the buyer
 *   pnpm dev                           # with .env.local pointing at the fork
 *   E2E_BASE_URL=http://localhost:3000 FORK_RPC_URL=http://127.0.0.1:8545 pnpm test
 *
 * Never moves the fork's clock, so the silent-buyer claim is covered by the Foundry tests.
 */
import {
  encodeCurrency,
  encodeReceiptOffer,
  erc2771ForwarderAbi,
  escrowId,
  forwardRequestTypedData,
  orderHash,
  protectedPayAbi,
  QIEDEX_ROUTER,
  qieMainnet,
  QUSDC_ADDRESS,
  receiptTypedData,
  tradeLogAbi,
  trueVendorRegistryAbi,
  WQIE_ADDRESS,
  type Receipt,
} from "@truevendor/core";
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  erc20Abi,
  http,
  parseAbi,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { beforeAll, describe, expect, it } from "vitest";

import type { ApiEscrow, ApiQieQuote } from "@/lib/api";

const BASE_URL = process.env.E2E_BASE_URL;
const RPC = process.env.FORK_RPC_URL;
const run = BASE_URL && RPC ? describe : describe.skip;

// Anvil's well-known development keys. Never use on a real network.
const seller = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const attester = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const buyer = privateKeyToAccount("0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6");

const NAME = "anish.qie";
const PRICE = 10_000_000n; // 10 QUSDC

const routerAbi = parseAbi([
  "function swapETHForExactTokens(uint256 amountOut, address[] path, address to, uint256 deadline) payable returns (uint256[])",
]);

interface Deployment {
  forwarder: Address;
  registry: Address;
  tradeLog: Address;
  protectedPay: Address;
}

run("ProtectedPay on a QIE Mainnet fork", () => {
  const client = createPublicClient({ chain: qieMainnet, transport: http(RPC) });
  const buyerWallet = createWalletClient({ account: buyer, chain: qieMainnet, transport: http(RPC) });
  let deployment: Deployment;

  async function api<T = Record<string, unknown>>(path: string, body?: unknown): Promise<{ status: number; body: T }> {
    const response = await fetch(`${BASE_URL}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as T };
  }

  async function sponsored(account: PrivateKeyAccount, to: Address, data: Hex, gas = 500_000n) {
    const nonce = await client.readContract({
      address: deployment.forwarder,
      abi: erc2771ForwarderAbi,
      functionName: "nonces",
      args: [account.address],
    });
    const message = { from: account.address, to, value: 0n, gas, nonce, deadline: Math.floor(Date.now() / 1000) + 600, data };
    const signature = await account.signTypedData(forwardRequestTypedData(1990, deployment.forwarder, message));
    return api<{ hash?: Hex; error?: { code: string; message: string } }>("/api/relay", {
      from: message.from,
      to,
      gas: message.gas.toString(),
      deadline: message.deadline,
      data,
      signature,
    });
  }

  async function mined(hash: Hex | undefined) {
    expect(hash).toMatch(/^0x[0-9a-f]{64}$/);
    const receipt = await client.waitForTransactionReceipt({ hash: hash! });
    expect(receipt.status).toBe("success");
    return receipt;
  }

  const qusdc = (account: Address) =>
    client.readContract({ address: QUSDC_ADDRESS, abi: erc20Abi, functionName: "balanceOf", args: [account] });

  async function protectedOffer(description: string) {
    const salt = toHex(crypto.getRandomValues(new Uint8Array(32)));
    const receipt: Receipt = {
      vendor: seller.address,
      buyer: buyer.address,
      orderHash: orderHash(description, salt),
      amount: PRICE,
      currency: encodeCurrency("QUSDC"),
      deadline: BigInt(Math.floor(Date.now() / 1000) + 7 * 86_400),
    };
    const typed = receiptTypedData(1990, deployment.tradeLog, receipt);
    const vendorSignature = await seller.signTypedData(typed);
    const payload = encodeReceiptOffer({
      chainId: 1990,
      tradeLog: deployment.tradeLog,
      receipt,
      description,
      salt,
      vendorSignature,
      protectedPay: deployment.protectedPay,
    });
    return { receipt, typed, vendorSignature, payload, id: escrowId(receipt.vendor, receipt.orderHash) };
  }

  const escrowOf = (id: Hex) => api<{ escrow: ApiEscrow | null }>(`/api/escrow?id=${id}`).then((r) => r.body.escrow);

  beforeAll(async () => {
    const env = await import("node:fs").then((fs) => fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8"));
    const read = (key: string) => new RegExp(`^${key}=(.*)$`, "m").exec(env)?.[1]?.trim() as Address;
    deployment = {
      forwarder: read("NEXT_PUBLIC_FORWARDER"),
      registry: read("NEXT_PUBLIC_REGISTRY"),
      tradeLog: read("NEXT_PUBLIC_TRADE_LOG"),
      protectedPay: read("NEXT_PUBLIC_PROTECTED_PAY"),
    };
    expect(deployment.protectedPay, "NEXT_PUBLIC_PROTECTED_PAY in .env.local").toMatch(/^0x[0-9a-fA-F]{40}$/);

    const registered = await client.readContract({
      address: deployment.registry,
      abi: trueVendorRegistryAbi,
      functionName: "isRegistered",
      args: [seller.address],
    });
    if (!registered) {
      const data = encodeFunctionData({ abi: trueVendorRegistryAbi, functionName: "register", args: [NAME] });
      await mined((await sponsored(seller, deployment.registry, data, 400_000n)).body.hash);
    }

    // The buyer gets QUSDC the way a real one would: on QIEDEX.
    if ((await qusdc(buyer.address)) < 2n * PRICE) {
      const hash = await buyerWallet.writeContract({
        address: QIEDEX_ROUTER,
        abi: routerAbi,
        functionName: "swapETHForExactTokens",
        args: [2n * PRICE, [WQIE_ADDRESS, QUSDC_ADDRESS], buyer.address, BigInt(Math.floor(Date.now() / 1000) + 600)],
        value: 1_000n * 10n ** 18n,
      });
      await mined(hash);
    }
  });

  it("never sponsors native-QIE funding or dispute resolution", async () => {
    const { receipt, vendorSignature, id } = await protectedOffer("Not sponsored");
    const fundWithQie = encodeFunctionData({ abi: protectedPayAbi, functionName: "fundWithQie", args: [receipt, vendorSignature] });
    expect((await sponsored(buyer, deployment.protectedPay, fundWithQie)).status).toBe(403);
    const resolve = encodeFunctionData({ abi: protectedPayAbi, functionName: "resolveDispute", args: [id, 0n, ""] });
    expect((await sponsored(attester, deployment.protectedPay, resolve)).status).toBe(403);
  });

  it("explains a QUSDC payment the buyer hasn't approved", async () => {
    const { receipt, vendorSignature } = await protectedOffer("Unapproved");
    await mined(
      await buyerWallet.writeContract({
        address: QUSDC_ADDRESS,
        abi: erc20Abi,
        functionName: "approve",
        args: [deployment.protectedPay, 0n],
      }),
    );
    const fund = encodeFunctionData({ abi: protectedPayAbi, functionName: "fund", args: [receipt, vendorSignature] });
    const result = await sponsored(buyer, deployment.protectedPay, fund);
    expect(result.status).toBe(422);
    expect(result.body.error?.code).toBe("ERC20InsufficientAllowance");
  });

  it("holds a gas-free QUSDC payment, then releases it and records the trade when the buyer confirms", async () => {
    const offer = await protectedOffer("Leather sandals, size 42");
    await mined(
      await buyerWallet.writeContract({
        address: QUSDC_ADDRESS,
        abi: erc20Abi,
        functionName: "approve",
        args: [deployment.protectedPay, PRICE],
      }),
    );
    const buyerQieBefore = await client.getBalance({ address: buyer.address });
    const fund = encodeFunctionData({ abi: protectedPayAbi, functionName: "fund", args: [offer.receipt, offer.vendorSignature] });
    await mined((await sponsored(buyer, deployment.protectedPay, fund)).body.hash);
    expect(await client.getBalance({ address: buyer.address }), "relayer paid the gas").toBe(buyerQieBefore);

    const held = await escrowOf(offer.id);
    expect(held).toMatchObject({ status: "funded", amount: PRICE.toString(), amountLabel: "QUSDC 10", qieSpent: "0" });
    expect(held?.actions).toMatchObject({ confirm: true, dispute: true, claim: false, refund: true });
    const byOrder = await api<{ escrow: ApiEscrow | null }>(
      `/api/escrow?vendor=${seller.address}&orderHash=${offer.receipt.orderHash}`,
    );
    expect(byOrder.body.escrow?.id).toBe(offer.id);
    const listed = await api<{ escrows: ApiEscrow[] }>(`/api/escrow?buyer=${buyer.address}&limit=5`);
    expect(listed.body.escrows[0]?.id).toBe(offer.id);

    const buyerSignature = await buyer.signTypedData(offer.typed);
    const plainRecord = await api("/api/receipts", { payload: offer.payload, buyerSignature });
    expect(plainRecord.status, "an open escrow is released, not just recorded").toBe(409);

    const wrongSigner = await api("/api/escrow/confirm", {
      payload: offer.payload,
      buyerSignature: await attester.signTypedData(offer.typed),
    });
    expect(wrongSigner.status).toBe(400);

    const [sellerBefore, stats] = await Promise.all([
      qusdc(seller.address),
      client.readContract({ address: deployment.tradeLog, abi: tradeLogAbi, functionName: "statsOf", args: [seller.address] }),
    ]);
    const confirmed = await api<{ hash: Hex; escrowId: Hex }>("/api/escrow/confirm", { payload: offer.payload, buyerSignature });
    expect(confirmed.body.escrowId).toBe(offer.id);
    await mined(confirmed.body.hash);

    expect((await qusdc(seller.address)) - sellerBefore).toBe(PRICE);
    const after = await client.readContract({
      address: deployment.tradeLog,
      abi: tradeLogAbi,
      functionName: "statsOf",
      args: [seller.address],
    });
    expect(after.trades).toBe(stats.trades + 1);
    expect(await client.readContract({
      address: deployment.tradeLog,
      abi: tradeLogAbi,
      functionName: "isOrderRecorded",
      args: [seller.address, offer.receipt.orderHash],
    })).toBe(true);
    expect((await escrowOf(offer.id))?.status).toBe("confirmed");

    const replay = await api("/api/escrow/confirm", { payload: offer.payload, buyerSignature });
    expect(replay.status).toBe(409);
  });

  it("takes native QIE within the oracle bound; a dispute freezes it until the seller refunds", async () => {
    const quote = await api<ApiQieQuote>(`/api/escrow/quote?amount=${PRICE}`);
    expect(quote.body.payable).toBe(true);
    const value = BigInt(quote.body.suggestedValue);
    expect(value).toBeGreaterThan(BigInt(quote.body.qieIn));
    expect(value).toBeLessThanOrEqual(BigInt(quote.body.maxQieIn));

    const offer = await protectedOffer("Ankara fabric, 6 yards");
    const qieBefore = await client.getBalance({ address: buyer.address });
    const funded = await mined(
      await buyerWallet.writeContract({
        address: deployment.protectedPay,
        abi: protectedPayAbi,
        functionName: "fundWithQie",
        args: [offer.receipt, offer.vendorSignature],
        value,
      }),
    );
    const held = await escrowOf(offer.id);
    expect(held?.status).toBe("funded");
    const spent = BigInt(held!.qieSpent);
    expect(spent).toBeGreaterThan(0n);
    expect(spent).toBeLessThan(value);
    const gas = funded.gasUsed * funded.effectiveGasPrice;
    expect(await client.getBalance({ address: buyer.address }), "unused QIE refunded").toBe(qieBefore - spent - gas);

    const call = (functionName: "openDispute" | "respond", text: string) =>
      encodeFunctionData({ abi: protectedPayAbi, functionName, args: [offer.id, text] });
    const reason = "Only 4 yards arrived";
    await mined((await sponsored(buyer, deployment.protectedPay, call("openDispute", reason), 400_000n)).body.hash);

    const claim = encodeFunctionData({ abi: protectedPayAbi, functionName: "claim", args: [offer.id] });
    const frozen = await sponsored(seller, deployment.protectedPay, claim, 250_000n);
    expect(frozen.status).toBe(422);
    expect(frozen.body.error?.code).toBe("EscrowDisputed");
    const impostor = await sponsored(buyer, deployment.protectedPay, call("respond", "Seller agrees"), 400_000n);
    expect(impostor.body.error?.code).toBe("NotVendor");

    const reply = "Sorry, refunding you in full now";
    await mined((await sponsored(seller, deployment.protectedPay, call("respond", reply), 400_000n)).body.hash);
    expect((await escrowOf(offer.id))?.actions).toMatchObject({ claim: false, dispute: false, refund: true, resolve: true });

    const buyerBefore = await qusdc(buyer.address);
    const refund = encodeFunctionData({ abi: protectedPayAbi, functionName: "refund", args: [offer.id] });
    await mined((await sponsored(seller, deployment.protectedPay, refund, 250_000n)).body.hash);
    expect((await qusdc(buyer.address)) - buyerBefore).toBe(PRICE);

    expect(await escrowOf(offer.id)).toMatchObject({
      status: "refunded",
      refunded: PRICE.toString(),
      reason,
      response: reply,
    });
  });
});
