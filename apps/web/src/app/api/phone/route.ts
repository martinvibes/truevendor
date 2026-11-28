import { maskPhone, normalizePhone } from "@truevendor/core";
import { z } from "zod";

import { apiError, json, readJson, tooManyRequests } from "@/server/http";
import { clientIp, RateLimiter } from "@/server/rateLimit";
import { phoneCommitment } from "@/server/secrets";

export const dynamic = "force-dynamic";

/** Tight: each call is one guess at a number, so this limit is what keeps numbers private. */
const limiter = new RateLimiter(10, 4);

const Body = z.object({ phone: z.string().min(4).max(32) });

/**
 * Returns the private on-chain subject for a WhatsApp number. Sellers use it to request a
 * WhatsApp binding; attesters use it to confirm the number that messaged them.
 */
export async function POST(request: Request) {
  const commit = phoneCommitment();
  if (!commit) return apiError(503, "not_configured", "WhatsApp verification isn't enabled here.");

  const limit = limiter.take(clientIp(request));
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const parsed = Body.safeParse(await readJson(request));
  const e164 = parsed.success ? normalizePhone(parsed.data.phone) : null;
  if (!e164) return apiError(400, "invalid_phone", "Enter a full phone number, e.g. 0803 123 4567.");

  return json({ subject: commit(e164), hint: maskPhone(e164) });
}
