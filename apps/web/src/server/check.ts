import "server-only";

import { checkIdentifier, confirmPayee, payeeStep, traceOf } from "@truevendor/core";

import { toApiVerdict, type ApiVerdict } from "@/lib/api";

import { phoneCommitment } from "./secrets";
import { getSnapshot } from "./snapshot";

/**
 * One Confirmation-of-Payee check against the live registry: who `q` is, and, with `payee`,
 * whether that payment destination is theirs. The API, the docs sample and the check page all
 * call this, so they can't disagree.
 */
export async function runCheck(q: string, payee: string | undefined, origin: string): Promise<ApiVerdict> {
  const snapshot = await getSnapshot();
  const options = { phoneCommitment: phoneCommitment() ?? undefined };
  const seller = checkIdentifier(q, snapshot, options);
  const verdict = payee ? confirmPayee(q, payee, snapshot, options) : seller;
  const trace = traceOf(seller, snapshot);
  if (payee) trace.push(payeeStep(seller, verdict));
  return toApiVerdict(verdict, snapshot, origin, trace);
}
