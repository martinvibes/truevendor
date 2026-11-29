import { isEscrowOpen, tradeLogAbi } from "@truevendor/core";
import type { Hex } from "viem";
import { z } from "zod";

import { deployment } from "@/lib/config";
import { revertReason } from "@/lib/contractErrors";
import { publicClient } from "@/server/chain";
import { apiError, json, readJson, tooManyRequests } from "@/server/http";
import { clientIp, RateLimiter } from "@/server/rateLimit";
import { checkOffer, verifyBuyerSignature } from "@/server/receipts";
import { relayerWallet } from "@/server/relayer";
import { invalidateSnapshot } from "@/server/snapshot";

export const dynamic = "force-dynamic";

const limiter = new RateLimiter(10, 5);

const Body = z.object({
  payload: z.string().min(1).max(4_000),
  buyerSignature: z.string().regex(/^0x([0-9a-fA-F]{2})+$/).transform((v) => v as Hex),
});

/** Records a co-signed delivery receipt on-chain, paying the gas. */
export async function POST(request: Request) {
  if (!deployment) return apiError(503, "not_configured", "TrueVendor isn't configured.");
  const wallet = relayerWallet();
  if (!wallet?.account) return apiError(503, "relay_disabled", "Gas sponsorship is off. Record it from your wallet.");

  const limit = limiter.take(clientIp(request));
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const parsed = Body.safeParse(await readJson(request));
  if (!parsed.success) return apiError(400, "invalid_request", "Malformed request.");

  const check = await checkOffer(parsed.data.payload);
  if (!check.ok) return apiError(400, "invalid_receipt", check.reason);
  if (check.recorded) return apiError(409, "OrderAlreadyRecorded", "This delivery is already recorded.");
  // A paid escrow is released and recorded in one step by /api/escrow/confirm.
  if (check.escrow && isEscrowOpen(check.escrow.status)) {
    return apiError(409, "EscrowOpen", "This payment is held by ProtectedPay. Confirm delivery to release it.");
  }
  if (!(await verifyBuyerSignature(check.offer, parsed.data.buyerSignature))) {
    return apiError(400, "InvalidBuyerSignature", "Sign with the wallet this receipt was made for.");
  }

  const args = [check.offer.receipt, check.offer.vendorSignature, parsed.data.buyerSignature] as const;
  try {
    await publicClient.simulateContract({
      address: deployment.tradeLog,
      abi: tradeLogAbi,
      functionName: "record",
      args,
      account: wallet.account,
    });
  } catch (error) {
    const reason = revertReason(error);
    if (reason) return apiError(422, reason.name, reason.message);
    console.error("receipt simulation failed", error);
    return apiError(502, "chain_unavailable", "Couldn't reach QIE Mainnet. Try again in a moment.");
  }

  try {
    const hash = await wallet.writeContract({
      account: wallet.account,
      chain: wallet.chain,
      address: deployment.tradeLog,
      abi: tradeLogAbi,
      functionName: "record",
      args,
    });
    invalidateSnapshot();
    return json({ hash });
  } catch (error) {
    console.error("receipt submission failed", error);
    return apiError(502, "relay_failed", "Couldn't submit the receipt. Try again.");
  }
}
