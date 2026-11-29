/**
 * Bank account checks end to end against a local fork of QIE Mainnet and a running web server.
 * Same setup as e2e.fork.test.ts (run that first: it registers anish.qie):
 *
 *   E2E_BASE_URL=http://localhost:3000 FORK_RPC_URL=http://127.0.0.1:8545 pnpm test
 *
 * The seller publishes a NUBAN through the real flow: the server turns it into a keyed subject
 * and a masked label, and only those go on-chain. Leaves GTBank ····6789 on anish.qie's profile
 * for demos.
 */
import { erc2771ForwarderAbi, forwardRequestTypedData, qieMainnet, trueVendorRegistryAbi } from "@truevendor/core";
import { createPublicClient, encodeFunctionData, http, stringToHex, type Address, type Hex } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { beforeAll, describe, expect, it } from "vitest";

import type { ApiVerdict } from "@/lib/api";

const BASE_URL = process.env.E2E_BASE_URL;
const RPC = process.env.FORK_RPC_URL;
const run = BASE_URL && RPC ? describe : describe.skip;

// Anvil's well-known development keys. Never use on a real network.
const seller = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const buyer = privateKeyToAccount("0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6");

const NAME = "anish.qie";
const HANDLE = "anish.styles";
/** The demo account left on the profile. */
const ACCOUNT = "0123456789";
/** Added and removed again by the test. */
const SPARE = "2001112223";

interface Prepared {
  subject: Hex;
  display: string;
  bank: string | null;
}

run("Bank accounts on a QIE Mainnet fork", () => {
  const client = createPublicClient({ chain: qieMainnet, transport: http(RPC) });
  let deployment: { forwarder: Address; registry: Address };

  async function api<T = Record<string, unknown>>(path: string, body?: unknown): Promise<{ status: number; body: T }> {
    const response = await fetch(`${BASE_URL}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as T };
  }

  async function sponsored(account: PrivateKeyAccount, data: Hex, gas = 250_000n) {
    const nonce = await client.readContract({
      address: deployment.forwarder,
      abi: erc2771ForwarderAbi,
      functionName: "nonces",
      args: [account.address],
    });
    const to = deployment.registry;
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

  const listed = (subject: Hex) =>
    client.readContract({
      address: deployment.registry,
      abi: trueVendorRegistryAbi,
      functionName: "hasPayeeAccount",
      args: [seller.address, subject],
    });

  const add = (p: Prepared) =>
    encodeFunctionData({ abi: trueVendorRegistryAbi, functionName: "addPayeeAccount", args: [p.subject, p.display] });

  /** The server caches the registry for a few seconds; poll until `done` holds. */
  async function check(q: string, payee: string | undefined, done: (v: ApiVerdict) => boolean) {
    for (let attempt = 0; ; attempt++) {
      const { body } = await api<ApiVerdict>("/api/v1/check", { q, payee });
      if (done(body) || attempt === 14) return body;
      await new Promise((r) => setTimeout(r, 2_000));
    }
  }

  beforeAll(async () => {
    const env = await import("node:fs").then((fs) => fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8"));
    const read = (key: string) => new RegExp(`^${key}=(.*)$`, "m").exec(env)?.[1]?.trim() as Address;
    deployment = { forwarder: read("NEXT_PUBLIC_FORWARDER"), registry: read("NEXT_PUBLIC_REGISTRY") };
    const registered = await client.readContract({
      address: deployment.registry,
      abi: trueVendorRegistryAbi,
      functionName: "isRegistered",
      args: [seller.address],
    });
    expect(registered, "run e2e.fork.test.ts first: it registers anish.qie").toBe(true);
  });

  it("turns an account number into a private subject and a masked label", async () => {
    const { status, body } = await api<Prepared>("/api/bank-account", { account: `${ACCOUNT} GTBank` });
    expect(status).toBe(200);
    expect(body).toMatchObject({ display: "GTBank ····6789", bank: "gtbank" });
    expect(body.subject).toMatch(/^0x[0-9a-f]{64}$/);

    const byId = await api<Prepared>("/api/bank-account", { account: ACCOUNT, bank: "gtbank" });
    expect(byId.body).toEqual(body);

    expect((await api("/api/bank-account", { account: "12345" })).status).toBe(400);
    const unknown = await api<{ error: { code: string } }>("/api/bank-account", { account: ACCOUNT, bank: "Bank of Narnia" });
    expect(unknown.body.error.code).toBe("unknown_bank");
  });

  it("publishes the seller's account gas-free without putting the number on-chain", async () => {
    const { body: account } = await api<Prepared>("/api/bank-account", { account: ACCOUNT, bank: "gtbank" });
    if (!(await listed(account.subject))) {
      const result = await sponsored(seller, add(account));
      const receipt = await mined(result.body.hash);
      const tx = await client.getTransaction({ hash: receipt.transactionHash });
      expect(tx.input).not.toContain(stringToHex(ACCOUNT).slice(2));
    }
    expect(await listed(account.subject)).toBe(true);

    const again = await sponsored(seller, add(account));
    expect(again.status).toBe(422);
    expect(again.body.error?.code).toBe("PayeeAccountExists");

    const impostor = await sponsored(buyer, add(account));
    expect(impostor.status).toBe(422);
    expect(impostor.body.error?.code).toBe("NotRegistered");
  });

  it("matches the account to the seller that published it, masked", async () => {
    const verdict = await check(`${ACCOUNT} GTBank`, undefined, (v) => v.status === "match");
    expect(verdict.status).toBe("match");
    expect(verdict.matchedBy).toBe("bank_account");
    expect(verdict.vendor?.qieName).toBe(NAME);
    expect(verdict.input).toEqual({ kind: "bankAccount", label: "GTBank ····6789", value: null });
    expect(verdict.vendor?.payeeAccounts.map((a) => a.display)).toContain("GTBank ····6789");
    expect(JSON.stringify(verdict)).not.toContain(ACCOUNT);
  });

  it("confirms the payee for the seller and rejects an account they never published", async () => {
    const own = await check(`@${HANDLE}`, ACCOUNT, (v) => v.status === "match");
    expect(own.status).toBe("match");
    expect(own.headline).toBe(`GTBank ····6789 is on ${NAME}'s pass`);
    expect(own.trace.at(-1)).toMatchObject({ step: "payee", result: "pass" });

    const other = await check(`@${HANDLE}`, "0123450000", () => true);
    expect(other.status).toBe("no_match");
    expect(other.detail).toContain("GTBank ····6789");

    const otherBank = await check(`@${HANDLE}`, `${ACCOUNT} Zenith`, () => true);
    expect(otherBank.status).toBe("no_match");
    expect(otherBank.headline).toBe(`${NAME} published this number at GTBank`);
  });

  it("lets the seller remove an account, gas-free", async () => {
    const { body: spare } = await api<Prepared>("/api/bank-account", { account: SPARE, bank: "kuda" });
    if (!(await listed(spare.subject))) await mined((await sponsored(seller, add(spare))).body.hash);
    expect((await check(SPARE, undefined, (v) => v.status === "match")).status).toBe("match");

    const remove = encodeFunctionData({
      abi: trueVendorRegistryAbi,
      functionName: "removePayeeAccount",
      args: [spare.subject],
    });
    await mined((await sponsored(seller, remove)).body.hash);
    expect(await listed(spare.subject)).toBe(false);
    expect((await check(SPARE, undefined, (v) => v.status !== "match")).status).toBe("unverified");
  });
});
