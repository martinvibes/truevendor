import { isEscrowOpen, protectedPayAbi } from "@truevendor/core";
import type { Hex } from "viem";
import { z } from "zod";

import { deployment } from "@/lib/config";
import { revertReason } from "@/lib/contractErrors";
import { publicClient } from "@/server/chain";
import { apiError, json, readJson, tooManyRequests } from "@/server/http";
import { clientIp, RateLimiter } from "@/server/rateLimit";
import { checkOffer, verifyBuyerSignature } from "@/server/receipts";
import { relayerWallet, SPONSORED_ABI } from "@/server/relayer";
import { invalidateSnapshot } from "@/server/snapshot";

export const dynamic = "force-dynamic";

const limiter = new RateLimiter(10, 5);

const Body = z.object({
  payload: z.string().min(1).max(4_000),
  buyerSignature: z.string().regex(/^0x([0-9a-fA-F]{2})+$/).transform((v) => v as Hex),
});

/** ProtectedPay's functions plus every error its nested calls (TradeLog, registry) can raise. */
const ABI = [...protectedPayAbi, ...SPONSORED_ABI.filter((item) => item.type === "error")];

/**
 * Confirms delivery of a protected order, paying the gas: releases the escrowed QUSDC to the
 * seller and records the co-signed trade. The buyer's receipt signature is the authorisation,
 * so the relayer can submit it directly (no forwarder).
 *   POST /api/escrow/confirm {"payload": "<receipt link payload>", "buyerSignature": "0x…"}
 *   → {"hash": "0x…", "escrowId": "0x…"}
 */
export async function POST(request: Request) {
  if (!deployment?.protectedPay) return apiError(503, "not_configured", "ProtectedPay isn't enabled here.");
  const wallet = relayerWallet();
  if (!wallet?.account) return apiError(503, "relay_disabled", "Gas sponsorship is off. Confirm from your wallet.");

  const limit = limiter.take(clientIp(request));
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const parsed = Body.safeParse(await readJson(request));
  if (!parsed.success) return apiError(400, "invalid_request", "Malformed request.");

  const check = await checkOffer(parsed.data.payload);
  if (!check.ok) return apiError(400, "invalid_receipt", check.reason);
  if (!check.offer.protectedPay) {
    return apiError(400, "not_protected", "This receipt isn't paid through ProtectedPay. Record it instead.");
  }
  const { escrow } = check;
  if (!escrow) return apiError(404, "not_funded", "The buyer hasn't paid this order into ProtectedPay yet.");
  if (!isEscrowOpen(escrow.status)) {
    return apiError(409, "EscrowNotOpen", "This payment has already been released or refunded.");
  }
  if (!(await verifyBuyerSignature(check.offer, parsed.data.buyerSignature))) {
    return apiError(400, "InvalidBuyerSignature", "Sign with the wallet this receipt was made for.");
  }

  const args = [escrow.id, check.offer.vendorSignature, parsed.data.buyerSignature] as const;
  try {
    await publicClient.simulateContract({
      address: deployment.protectedPay,
      abi: ABI,
      functionName: "confirmDelivery",
      args,
      account: wallet.account,
    });
  } catch (error) {
    const reason = revertReason(error);
    if (reason) return apiError(422, reason.name, reason.message);
    console.error("escrow confirm simulation failed", error);
    return apiError(502, "chain_unavailable", "Couldn't reach QIE Mainnet. Try again in a moment.");
  }

  try {
    const hash = await wallet.writeContract({
      account: wallet.account,
      chain: wallet.chain,
      address: deployment.protectedPay,
      abi: protectedPayAbi,
      functionName: "confirmDelivery",
      args,
    });
    invalidateSnapshot();
    return json({ hash, escrowId: escrow.id });
  } catch (error) {
    console.error("escrow confirm submission failed", error);
    return apiError(502, "relay_failed", "Couldn't submit the confirmation. Try again.");
  }
}
