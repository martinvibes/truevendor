/**
 * End-to-end test against a local fork of QIE Mainnet and a running web server.
 *
 *   anvil --fork-url https://rpc1mainnet.qie.digital --chain-id 1990
 *   ./scripts/fork-setup.sh            # deploys and points anish.qie at the test seller
 *   pnpm dev                           # with .env.local pointing at the fork
 *   E2E_BASE_URL=http://localhost:3000 FORK_RPC_URL=http://127.0.0.1:8545 pnpm test
 *
 * Exercises the real contracts and real QIE ID records through the public HTTP API:
 * gasless registration and binding, attester approval, verdicts, WhatsApp privacy,
 * co-signed receipts, and a dispute with the seller's public reply.
 */
import {
  encodeCurrency,
  encodeReceiptOffer,
  erc2771ForwarderAbi,
  forwardRequestTypedData,
  handleSubject,
  orderHash,
  PLATFORM_INFO,
  qieMainnet,
  receiptTypedData,
  tradeLogAbi,
  trueVendorRegistryAbi,
} from "@truevendor/core";
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  http,
  keccak256,
  stringToHex,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { beforeAll, describe, expect, it } from "vitest";

const BASE_URL = process.env.E2E_BASE_URL;
const RPC = process.env.FORK_RPC_URL;
const run = BASE_URL && RPC ? describe : describe.skip;

// Anvil's well-known development keys. Never use on a real network.
const seller = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const attester = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const buyer = privateKeyToAccount("0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6");

const NAME = "anish.qie";
const HANDLE = "anish.styles";
const TRON = "TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g";
const PHONE = "08031234567";

interface Deployment {
  forwarder: Address;
  registry: Address;
  tradeLog: Address;
}

run("TrueVendor on a QIE Mainnet fork", () => {
  const client = createPublicClient({ chain: qieMainnet, transport: http(RPC) });
  const attesterWallet = createWalletClient({ account: attester, chain: qieMainnet, transport: http(RPC) });
  let deployment: Deployment;
  /** Set by the receipt test; the dispute test reuses that delivery. */
  let delivery: { tradeId: bigint; payload: string } | undefined;

  async function api<T = Record<string, unknown>>(path: string, body?: unknown): Promise<{ status: number; body: T }> {
    const response = await fetch(`${BASE_URL}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as T };
  }

  async function sponsored(account: PrivateKeyAccount, to: Address, data: Hex, tamper = false) {
    const nonce = await client.readContract({
      address: deployment.forwarder,
      abi: erc2771ForwarderAbi,
      functionName: "nonces",
      args: [account.address],
    });
    const message = {
      from: account.address,
      to,
      value: 0n,
      gas: 400_000n,
      nonce,
      deadline: Math.floor(Date.now() / 1000) + 600,
      data,
    };
    const signature = await account.signTypedData(forwardRequestTypedData(1990, deployment.forwarder, message));
    return api<{ hash?: Hex; error?: { code: string } }>("/api/relay", {
      from: message.from,
      to,
      gas: message.gas.toString(),
      deadline: message.deadline,
      data,
      signature: tamper ? (`${signature.slice(0, -4)}0000` as Hex) : signature,
    });
  }

  async function mined(hash: Hex | undefined) {
    expect(hash).toMatch(/^0x[0-9a-f]{64}$/);
    const receipt = await client.waitForTransactionReceipt({ hash: hash! });
    expect(receipt.status).toBe("success");
  }

  /** Asks for review, accepting a request an interrupted earlier run left waiting. */
  async function requestReview(data: Hex) {
    const result = await sponsored(seller, deployment.registry, data);
    if (result.status === 422) expect(JSON.stringify(result.body)).toContain("RequestAlreadyPending");
    else await mined(result.body.hash);
  }

  /** Approves the newest waiting request for `subject`. */
  async function approvePendingRequest(subject: Hex) {
    const count = await client.readContract({ address: deployment.registry, abi: trueVendorRegistryAbi, functionName: "requestCount" });
    const offset = count > 200n ? count - 200n : 0n;
    const page = await client.readContract({
      address: deployment.registry,
      abi: trueVendorRegistryAbi,
      functionName: "requestsPage",
      args: [offset, count - offset],
    });
    const index = page.map((r) => r.status === 1 && r.subject === subject).lastIndexOf(true);
    expect(index, "no waiting request for this subject").toBeGreaterThanOrEqual(0);
    const hash = await attesterWallet.writeContract({
      address: deployment.registry,
      abi: trueVendorRegistryAbi,
      functionName: "approveRequest",
      args: [offset + BigInt(index), BigInt(Math.floor(Date.now() / 1000) + 180 * 86_400)],
    });
    await mined(hash);
  }

  async function check(q: string, payee?: string) {
    // The server caches the registry for a few seconds; poll until the new state shows up.
    for (let attempt = 0; attempt < 15; attempt++) {
      const result = await api<{ status: string; headline: string; vendor: { qieName: string } | null }>("/api/v1/check", { q, payee });
      if (result.body.status !== "unverified" || attempt === 14) return result.body;
      await new Promise((r) => setTimeout(r, 2_000));
    }
    throw new Error("unreachable");
  }

  beforeAll(async () => {
    const env = await import("node:fs").then((fs) =>
      fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8"),
    );
    const read = (key: string) => new RegExp(`^${key}=(.*)$`, "m").exec(env)?.[1]?.trim() as Address;
    deployment = {
      forwarder: read("NEXT_PUBLIC_FORWARDER"),
      registry: read("NEXT_PUBLIC_REGISTRY"),
      tradeLog: read("NEXT_PUBLIC_TRADE_LOG"),
    };
  });

  it("refuses to sponsor attester-only calls and forged signatures", async () => {
    const approve = encodeFunctionData({ abi: trueVendorRegistryAbi, functionName: "approveRequest", args: [0n, 1n] });
    expect((await sponsored(seller, deployment.registry, approve)).status).toBe(403);

    const register = encodeFunctionData({ abi: trueVendorRegistryAbi, functionName: "register", args: [NAME] });
    expect((await sponsored(seller, deployment.registry, register, true)).status).toBe(400);
  });

  it("explains why a sponsored call would fail", async () => {
    const register = encodeFunctionData({ abi: trueVendorRegistryAbi, functionName: "register", args: [NAME] });
    const result = await sponsored(buyer, deployment.registry, register);
    expect(result.status).toBe(422);
    expect(result.body.error?.code).toBe("NameNotOwned");
  });

  it("registers a seller whose QIE ID resolves to their wallet, gas-free", async () => {
    const registered = await client.readContract({ address: deployment.registry, abi: trueVendorRegistryAbi, functionName: "isRegistered", args: [seller.address] });
    if (!registered) {
      const data = encodeFunctionData({ abi: trueVendorRegistryAbi, functionName: "register", args: [NAME] });
      const result = await sponsored(seller, deployment.registry, data);
      await mined(result.body.hash);
    }
    expect(await client.getBalance({ address: seller.address })).toBeGreaterThanOrEqual(0n);
    const vendor = await client.readContract({ address: deployment.registry, abi: trueVendorRegistryAbi, functionName: "vendorOfName", args: [NAME] });
    expect(vendor.toLowerCase()).toBe(seller.address.toLowerCase());
  });

  it("binds an Instagram handle after attester review and matches it", async () => {
    const data = encodeFunctionData({
      abi: trueVendorRegistryAbi,
      functionName: "requestBinding",
      args: [PLATFORM_INFO.instagram.index, handleSubject(HANDLE), HANDLE],
    });
    await requestReview(data);

    const duplicate = await sponsored(seller, deployment.registry, data);
    expect(duplicate.status).toBe(422);
    expect(JSON.stringify(duplicate.body)).toContain("already waiting for review");

    await approvePendingRequest(handleSubject(HANDLE));

    const verdict = await check(`https://instagram.com/${HANDLE}`);
    expect(verdict.status).toBe("match");
    expect(verdict.vendor?.qieName).toBe(NAME);
  });

  it("flags a copycat handle", async () => {
    const verdict = await check("@anish_styles");
    expect(verdict.status).toBe("close_match");
  });

  it("confirms the seller's real TRON address from QIE ID and rejects a poisoned one", async () => {
    expect((await check(`@${HANDLE}`, TRON)).status).toBe("match");
    const poisoned = `0x${seller.address.slice(2, 6)}${"9".repeat(32)}${seller.address.slice(-4)}`;
    const verdict = await check(`@${HANDLE}`, poisoned);
    expect(verdict.status).toBe("no_match");
    expect(verdict.headline).toContain("look-alike");
  });

  it("binds a WhatsApp number without putting it on-chain", async () => {
    const { body } = await api<{ subject: Hex; hint: string }>("/api/phone", { phone: PHONE });
    expect(body.hint).toBe("+234 *** *** 4567");
    expect(body.subject).not.toBe(keccak256(stringToHex("+2348031234567")));

    const data = encodeFunctionData({
      abi: trueVendorRegistryAbi,
      functionName: "requestBinding",
      args: [PLATFORM_INFO.whatsapp.index, body.subject, body.hint],
    });
    await requestReview(data);
    await approvePendingRequest(body.subject);

    const verdict = await check("+234 803 123 4567");
    expect(verdict.status).toBe("match");
  });

  it("records a delivery co-signed by seller and buyer", async () => {
    const before = await client.readContract({ address: deployment.tradeLog, abi: tradeLogAbi, functionName: "statsOf", args: [seller.address] });
    const description = "2 Ankara gowns, size 12";
    const salt = toHex(crypto.getRandomValues(new Uint8Array(32)));
    const receipt = {
      vendor: seller.address,
      buyer: buyer.address,
      orderHash: orderHash(description, salt),
      amount: 2_500_000n,
      currency: encodeCurrency("NGN"),
      deadline: BigInt(Math.floor(Date.now() / 1000) + 86_400),
    };
    const typed = receiptTypedData(1990, deployment.tradeLog, receipt);
    const payload = encodeReceiptOffer({
      chainId: 1990,
      tradeLog: deployment.tradeLog,
      receipt,
      description,
      salt,
      vendorSignature: await seller.signTypedData(typed),
    });

    const wrongSigner = await api("/api/receipts", { payload, buyerSignature: await attester.signTypedData(typed) });
    expect(wrongSigner.status).toBe(400);

    const result = await api<{ hash: Hex }>("/api/receipts", { payload, buyerSignature: await buyer.signTypedData(typed) });
    await mined(result.body.hash);

    const after = await client.readContract({ address: deployment.tradeLog, abi: tradeLogAbi, functionName: "statsOf", args: [seller.address] });
    expect(after.trades).toBe(before.trades + 1);
    const tradeId = await client.readContract({
      address: deployment.tradeLog,
      abi: tradeLogAbi,
      functionName: "tradeIdOf",
      args: [seller.address, receipt.orderHash],
    });
    delivery = { tradeId, payload };

    const replay = await api("/api/receipts", { payload, buyerSignature: await buyer.signTypedData(typed) });
    expect(replay.status).toBe(409);
  });

  it("lets the buyer report a problem and the seller reply in public, both gas-free", async () => {
    expect(delivery, "runs after the receipt test").toBeDefined();
    const { tradeId, payload } = delivery!;
    const call = (functionName: "openDispute" | "respond", text: string) =>
      encodeFunctionData({ abi: tradeLogAbi, functionName, args: [tradeId, text] });

    const reason = "Gown arrived in size 10, not 12";
    await mined((await sponsored(buyer, deployment.tradeLog, call("openDispute", reason))).body.hash);

    const empty = await sponsored(seller, deployment.tradeLog, call("respond", ""));
    expect(empty.status).toBe(422);
    expect(empty.body.error?.code).toBe("EmptyText");
    const impostor = await sponsored(buyer, deployment.tradeLog, call("respond", "Seller says sorry"));
    expect(impostor.status).toBe(422);
    expect(impostor.body.error?.code).toBe("NotVendor");

    const reply = "Size 12 went out today with GIG Logistics, tracking GIG-4471";
    await mined((await sponsored(seller, deployment.tradeLog, call("respond", reply))).body.hash);

    const page = await fetch(`${BASE_URL}/r/${payload}`).then((r) => r.text());
    expect(page).toContain(reason);
    expect(page).toContain(reply);

    const withdraw = encodeFunctionData({ abi: tradeLogAbi, functionName: "withdrawDispute", args: [tradeId] });
    await mined((await sponsored(buyer, deployment.tradeLog, withdraw)).body.hash);
    const notes = await client.readContract({
      address: deployment.tradeLog,
      abi: tradeLogAbi,
      functionName: "disputeNotesOf",
      args: [tradeId],
    });
    expect(notes).toEqual({ reason, response: reply });
  });
});
