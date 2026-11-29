import { maskBankAccount, parseBank, parseBankAccount } from "@truevendor/core";
import { z } from "zod";

import { apiError, json, readJson, tooManyRequests } from "@/server/http";
import { clientIp, RateLimiter } from "@/server/rateLimit";
import { bankAccountCommitment } from "@/server/secrets";

export const dynamic = "force-dynamic";

/** Tight: each call is one guess at an account number, so this limit is what keeps them private. */
const limiter = new RateLimiter(10, 4);

const Body = z.object({
  account: z.string().min(10).max(80),
  /** A bank id from NIGERIAN_BANKS or a bank's name; optional when `account` names the bank. */
  bank: z.string().max(60).optional(),
});

/**
 * Returns the private on-chain subject and the masked label for a bank account (NUBAN). Sellers
 * publish both with `addPayeeAccount(subject, display)` on the registry.
 *   POST /api/bank-account {"account": "0123456789", "bank": "gtbank"}
 *   → {"subject": "0x…", "display": "GTBank ····6789", "bank": "gtbank" | null}
 */
export async function POST(request: Request) {
  const commit = bankAccountCommitment();
  if (!commit) return apiError(503, "not_configured", "Bank account checks aren't enabled here.");

  const limit = limiter.take(clientIp(request));
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const parsed = Body.safeParse(await readJson(request));
  const account = parsed.success ? parseBankAccount(parsed.data.account) : null;
  if (!parsed.success || !account) {
    return apiError(400, "invalid_account", "Enter the 10-digit account number, e.g. 0123456789.");
  }
  const named = parsed.data.bank?.trim();
  const bank = named ? parseBank(named) : account.bank;
  if (named && !bank) return apiError(400, "unknown_bank", "We don't recognise that bank. Pick it from the list.");

  return json({ subject: commit(account.nuban), display: maskBankAccount(account.nuban, bank), bank });
}
