import type { ApiPayeeAccount, ApiVerdict } from "@/lib/api";

/** Said wherever a bank account matches: a self-published account only proves where it's listed. */
export const SELF_LISTED = "Sellers add bank accounts themselves. Check the name your bank shows before you send.";

/**
 * The seller's published account a bank check matched. The API masks the input ("GTBank ····6789",
 * or "Bank account ····6789" when no bank was named), so it is found by its last four digits.
 */
export function matchedAccount(verdict: ApiVerdict): ApiPayeeAccount | null {
  if (verdict.matchedBy !== "bank_account" || !verdict.vendor) return null;
  const last4 = /(\d{4})$/.exec(verdict.input.label)?.[1];
  const found = verdict.vendor.payeeAccounts.filter((a) => a.last4 === last4);
  return found.length === 1 ? found[0]! : null;
}

/**
 * The headline as the counter says it. A bank account on a seller's profile is "on their pass",
 * never "theirs": nobody checked who owns it.
 */
export function headlineOf(verdict: ApiVerdict): string {
  if (verdict.status === "match" && verdict.input.kind === "bankAccount" && verdict.vendor) {
    const shown = matchedAccount(verdict)?.display ?? verdict.input.label;
    return `${shown} is on ${verdict.vendor.qieName}'s pass`;
  }
  // "No verified seller lists Bank account ····6780" reads oddly; the meta row already shows the digits.
  const { kind, label } = verdict.input;
  if (verdict.status === "unverified" && kind === "bankAccount" && /^Bank account\b/.test(label)) {
    return verdict.headline.replace(label, "this account");
  }
  return verdict.headline;
}
