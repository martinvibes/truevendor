import { z } from "zod";

import { toApiQieQuote, type ApiQieQuote } from "@/lib/api";
import { protectedPayReader } from "@/server/escrow";
import { apiError, CORS_HEADERS, json, tooManyRequests } from "@/server/http";
import { clientIp, RateLimiter } from "@/server/rateLimit";

export const dynamic = "force-dynamic";

const limiter = new RateLimiter(30, 30);

/** QUSDC in 6-decimal units: 1 unit up to 10 million QUSDC. */
const Query = z.object({
  amount: z
    .string()
    .regex(/^\d{1,14}$/)
    .transform(BigInt)
    .refine((v) => v > 0n, "amount must be positive"),
});

/**
 * What paying a QUSDC amount in native QIE costs right now, bounded by the QIE/USD oracle.
 *   GET /api/escrow/quote?amount=25000000   (25 QUSDC)   → ApiQieQuote
 */
export async function GET(request: Request) {
  const escrows = protectedPayReader();
  if (!escrows) return apiError(503, "not_configured", "ProtectedPay isn't enabled here.", CORS_HEADERS);

  const limit = limiter.take(clientIp(request));
  if (!limit.ok) return tooManyRequests(limit.retryAfter, CORS_HEADERS);

  const parsed = Query.safeParse({ amount: new URL(request.url).searchParams.get("amount") ?? "" });
  if (!parsed.success) {
    return apiError(400, "invalid_request", "Pass amount in QUSDC's 6-decimal units.", CORS_HEADERS);
  }

  try {
    const quote = await escrows.quoteQie(parsed.data.amount);
    return json<ApiQieQuote>(toApiQieQuote(parsed.data.amount, quote), { headers: CORS_HEADERS });
  } catch (error) {
    console.error("QIE quote failed", error);
    return apiError(502, "chain_unavailable", "Couldn't reach QIE Mainnet. Try again in a moment.", CORS_HEADERS);
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
