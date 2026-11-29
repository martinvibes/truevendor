import { erc2771ForwarderAbi, type ForwardRequestData } from "@truevendor/core";
import { decodeFunctionData, isAddressEqual, type Address, type Hex } from "viem";
import { z } from "zod";

import { deployment } from "@/lib/config";
import { revertReason } from "@/lib/contractErrors";
import { publicClient } from "@/server/chain";
import { apiError, json, readJson, tooManyRequests } from "@/server/http";
import { clientIp, RateLimiter } from "@/server/rateLimit";
import { relayerWallet, SPONSORED_ABI, SPONSORED_ABIS } from "@/server/relayer";
import { invalidateSnapshot } from "@/server/snapshot";

export const dynamic = "force-dynamic";

const byIp = new RateLimiter(20, 10);
const bySender = new RateLimiter(10, 5);

/**
 * The only calls the relayer pays for. Attester and owner actions are never sponsored, and
 * neither is `fundWithQie` (it needs the buyer's own QIE as value).
 */
const SPONSORED = {
  registry: new Set([
    "register",
    "requestBinding",
    "cancelRequest",
    "revokeBinding",
    "addPayeeAccount",
    "removePayeeAccount",
  ]),
  tradeLog: new Set(["openDispute", "withdrawDispute", "respond"]),
  protectedPay: new Set(["fund", "openDispute", "respond", "refund", "claim"]),
} as const;
type Target = keyof typeof SPONSORED;

const MAX_GAS = 600_000n;
const MAX_DEADLINE_SECONDS = 3_600;

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/).transform((v) => v as Address);
const hex = z.string().regex(/^0x([0-9a-fA-F]{2})*$/).transform((v) => v as Hex);

const Body = z.object({
  from: address,
  to: address,
  gas: z.string().regex(/^\d{1,9}$/).transform(BigInt),
  deadline: z.number().int().positive(),
  data: hex,
  signature: hex,
});

/** Submits a seller's or buyer's signed ERC-2771 request and pays its gas. */
export async function POST(request: Request) {
  if (!deployment) return apiError(503, "not_configured", "TrueVendor isn't configured.");
  const wallet = relayerWallet();
  if (!wallet?.account) return apiError(503, "relay_disabled", "Gas sponsorship is off. Send the transaction from your wallet.");

  const ip = byIp.take(clientIp(request));
  if (!ip.ok) return tooManyRequests(ip.retryAfter);

  const parsed = Body.safeParse(await readJson(request));
  if (!parsed.success) return apiError(400, "invalid_request", "Malformed request.");
  const body = parsed.data;

  const sender = bySender.take(body.from.toLowerCase());
  if (!sender.ok) return tooManyRequests(sender.retryAfter);

  const target: Target | null = isAddressEqual(body.to, deployment.registry)
    ? "registry"
    : isAddressEqual(body.to, deployment.tradeLog)
      ? "tradeLog"
      : deployment.protectedPay && isAddressEqual(body.to, deployment.protectedPay)
        ? "protectedPay"
        : null;
  if (!target) return apiError(403, "target_not_allowed", "That contract isn't sponsored.");

  // Decode against the target's own ABI: TradeLog and ProtectedPay share function names.
  let call: { functionName: string; args?: readonly unknown[] };
  try {
    call = decodeFunctionData({ abi: SPONSORED_ABIS[target], data: body.data });
  } catch {
    return apiError(400, "invalid_call", "Unrecognised call.");
  }
  if (!SPONSORED[target].has(call.functionName)) {
    return apiError(403, "call_not_allowed", "That action isn't sponsored.");
  }

  const now = Math.floor(Date.now() / 1000);
  if (body.gas > MAX_GAS) return apiError(400, "gas_too_high", "Gas limit too high.");
  if (body.deadline <= now || body.deadline > now + MAX_DEADLINE_SECONDS) {
    return apiError(400, "bad_deadline", "This request expired. Try again.");
  }

  const forwardRequest: ForwardRequestData = { ...body, value: 0n };
  const valid = await publicClient.readContract({
    address: deployment.forwarder,
    abi: erc2771ForwarderAbi,
    functionName: "verify",
    args: [forwardRequest],
  });
  if (!valid) return apiError(400, "invalid_signature", "The signature didn't verify. Try again.");

  // The forwarder hides inner revert reasons, so simulate the call as the sender to explain failures.
  try {
    // The target's functions plus every error a nested call can raise (registry, QUSDC).
    await publicClient.simulateContract({
      address: body.to,
      abi: [...SPONSORED_ABIS[target], ...SPONSORED_ABI.filter((item) => item.type === "error")],
      functionName: call.functionName,
      args: call.args,
      account: body.from,
    } as Parameters<typeof publicClient.simulateContract>[0]);
  } catch (error) {
    const reason = revertReason(error);
    if (reason) return apiError(422, reason.name, reason.message);
    console.error("relay simulation failed", error);
    return apiError(502, "chain_unavailable", "Couldn't reach QIE Mainnet. Try again in a moment.");
  }

  try {
    const hash = await wallet.writeContract({
      account: wallet.account,
      chain: wallet.chain,
      address: deployment.forwarder,
      abi: erc2771ForwarderAbi,
      functionName: "execute",
      args: [forwardRequest],
      gas: body.gas + 150_000n,
    });
    invalidateSnapshot();
    return json({ hash });
  } catch (error) {
    console.error("relay submission failed", error);
    return apiError(502, "relay_failed", "Couldn't submit the transaction. Try again.");
  }
}
