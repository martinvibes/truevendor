import { checkIdentifier, confirmPayee } from "@truevendor/core";
import { z } from "zod";

import { toApiVerdict, type ApiVerdict } from "@/lib/api";
import { NotConfiguredError } from "@/server/chain";
import { apiError, CORS_HEADERS, json, readJson, tooManyRequests } from "@/server/http";
import { clientIp, RateLimiter } from "@/server/rateLimit";
import { phoneCommitment } from "@/server/secrets";
import { getSnapshot } from "@/server/snapshot";

export const dynamic = "force-dynamic";

const limiter = new RateLimiter(30, 30);

const CheckQuery = z.object({
  q: z.string().trim().min(1, "Missing q").max(200),
  payee: z.string().trim().max(200).optional(),
});

/**
 * Confirmation of Payee.
 *   GET  /api/v1/check?q=<seller>[&payee=<payment details>]
 *   POST /api/v1/check {"q": "...", "payee": "..."}   (preferred for phone numbers)
 */
async function handle(request: Request, input: unknown) {
  const limit = limiter.take(clientIp(request));
  if (!limit.ok) return tooManyRequests(limit.retryAfter, CORS_HEADERS);

  const parsed = CheckQuery.safeParse(input);
  if (!parsed.success) {
    return apiError(400, "invalid_request", parsed.error.issues[0]?.message ?? "Invalid request", CORS_HEADERS);
  }
  const { q, payee } = parsed.data;

  try {
    const snapshot = await getSnapshot();
    const options = { phoneCommitment: phoneCommitment() ?? undefined };
    const verdict = payee ? confirmPayee(q, payee, snapshot, options) : checkIdentifier(q, snapshot, options);
    return json<ApiVerdict>(toApiVerdict(verdict, snapshot, new URL(request.url).origin), { headers: CORS_HEADERS });
  } catch (error) {
    if (error instanceof NotConfiguredError) {
      return apiError(503, "not_configured", error.message, CORS_HEADERS);
    }
    console.error("check failed", error);
    return apiError(502, "chain_unavailable", "Couldn't reach QIE Mainnet. Try again in a moment.", CORS_HEADERS);
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return handle(request, { q: params.get("q") ?? "", payee: params.get("payee") || undefined });
}

export async function POST(request: Request) {
  const body = await readJson(request);
  return handle(request, body);
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
