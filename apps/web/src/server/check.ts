import "server-only";

import { checkIdentifier, confirmPayee, payeeStep, traceOf } from "@truevendor/core";

import { toApiVendor, toApiVerdict, type ApiVendor, type ApiVerdict } from "@/lib/api";

import { bankAccountCommitment, phoneCommitment } from "./secrets";
import { getSnapshot } from "./snapshot";

/**
 * One Confirmation-of-Payee check against the live registry: who `q` is, and, with `payee`,
 * whether that payment destination is theirs. The API, the docs sample and the check page all
 * call this, so they can't disagree.
 */
export async function runCheck(q: string, payee: string | undefined, origin: string): Promise<ApiVerdict> {
  const snapshot = await getSnapshot();
  const options = {
    phoneCommitment: phoneCommitment() ?? undefined,
    bankAccountCommitment: bankAccountCommitment() ?? undefined,
  };
  const seller = checkIdentifier(q, snapshot, options);
  const verdict = payee ? confirmPayee(q, payee, snapshot, options) : seller;
  const trace = traceOf(seller, snapshot);
  if (payee) trace.push(payeeStep(seller, verdict));
  return toApiVerdict(verdict, snapshot, origin, trace);
}

/**
 * The verified seller a result is about: the match itself, or for a close match the genuine
 * seller being imitated, so the buyer can see who they meant to pay.
 */
export async function sellerBehind(verdict: ApiVerdict, origin: string): Promise<ApiVendor | null> {
  if (verdict.vendor) return verdict.vendor;
  const name = verdict.suggestions[0]?.qieName;
  if (!name) return null;
  const vendor = (await getSnapshot()).vendors.find((v) => v.qieName === name);
  return vendor ? toApiVendor(vendor, origin) : null;
}
