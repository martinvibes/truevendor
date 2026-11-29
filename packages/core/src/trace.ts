import { PAYOUT_CHAIN_LABEL, shortenAddress } from "./addresses";
import { bankName } from "./bank";
import { formatDate, plural } from "./format";
import { candidatePlatforms, type Identifier } from "./identifiers";
import { PLATFORM_INFO, type Platform } from "./platforms";
import type { RegistrySnapshot, VendorProfile } from "./types";
import type { Verdict } from "./verdict";

export type TraceResult = "pass" | "warn" | "fail" | "info";

/** One step the verdict engine took, phrased for a buyer. Rendered as "What we checked". */
export interface TraceStep {
  step: "read" | "search" | "compare" | "payouts" | "payee";
  result: TraceResult;
  text: string;
}

const block = (snapshot: RegistrySnapshot) => `block ${Number(snapshot.blockNumber).toLocaleString("en-US")}`;

function listLabels(platforms: readonly Platform[]): string {
  const labels = platforms.map((p) => PLATFORM_INFO[p].label);
  if (labels.length <= 2) return labels.join(" and ");
  return `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}

/** Live bindings a buyer can be matched against: active, and the seller's name still resolves. */
function liveBindings(snapshot: RegistrySnapshot, platforms: readonly Platform[]) {
  return snapshot.vendors
    .filter((v) => v.nameCurrent)
    .flatMap((v) => v.bindings.filter((b) => b.active && platforms.includes(b.platform)));
}

function readStep(identifier: Identifier): TraceStep {
  switch (identifier.kind) {
    case "handle": {
      const where = identifier.platform
        ? PLATFORM_INFO[identifier.platform].label
        : listLabels(candidatePlatforms(identifier.handle));
      return { step: "read", result: "info", text: `Read @${identifier.handle} as a handle on ${where}` };
    }
    case "phone":
      return { step: "read", result: "info", text: "Read a WhatsApp number. It is matched privately and never stored" };
    case "bankAccount": {
      const what = identifier.bank ? `${bankName(identifier.bank)} account number` : "bank account number";
      return { step: "read", result: "info", text: `Read a ${what}. It is matched privately and never stored` };
    }
    case "address":
      return { step: "read", result: "info", text: `Read a ${PAYOUT_CHAIN_LABEL[identifier.chain]} address` };
    case "qieName":
      return { step: "read", result: "info", text: `Read the QIE ID ${identifier.name}` };
    case "unknown":
      return { step: "read", result: "fail", text: `Couldn't read it: ${identifier.reason}` };
  }
}

function searchStep(identifier: Identifier, snapshot: RegistrySnapshot): TraceStep | null {
  const at = block(snapshot);
  switch (identifier.kind) {
    case "handle": {
      const platforms = identifier.platform ? [identifier.platform] : candidatePlatforms(identifier.handle);
      const n = liveBindings(snapshot, platforms).length;
      return { step: "search", result: "info", text: `Searched ${plural(n, "verified page")} on QIE Mainnet at ${at}` };
    }
    case "phone": {
      const n = liveBindings(snapshot, ["whatsapp"]).length;
      return { step: "search", result: "info", text: `Compared it with ${plural(n, "verified WhatsApp number")} at ${at}` };
    }
    case "bankAccount": {
      const n = snapshot.vendors
        .filter((v) => v.nameCurrent)
        .reduce((sum, v) => sum + (v.payeeAccounts?.length ?? 0), 0);
      return {
        step: "search",
        result: "info",
        text: `Compared it with ${plural(n, "bank account")} sellers published on TrueVendor at ${at}`,
      };
    }
    case "address": {
      const n = snapshot.vendors.filter((v) => v.nameCurrent).length;
      return {
        step: "search",
        result: "info",
        text: `Compared it with the payout addresses of ${plural(n, "verified seller")} at ${at}`,
      };
    }
    case "qieName":
      return {
        step: "search",
        result: "info",
        text: `Looked it up among ${plural(snapshot.vendors.length, "registered seller")} at ${at}`,
      };
    case "unknown":
      return null;
  }
}

function compareStep(verdict: Verdict): TraceStep {
  const { status, vendor, via, identifier } = verdict;
  const best = verdict.suggestions[0];

  if (status === "match" && vendor) {
    switch (via?.type) {
      case "binding":
        return {
          step: "compare",
          result: "pass",
          text: `Exact match: verified for ${vendor.qieName} on ${formatDate(via.binding.boundAt)}`,
        };
      case "payout":
        return { step: "compare", result: "pass", text: `Published in ${vendor.qieName}'s QIE ID records` };
      case "wallet":
        return { step: "compare", result: "pass", text: `It's the wallet ${vendor.qieName} registered with` };
      case "bankAccount":
        return {
          step: "compare",
          result: "pass",
          text: `${vendor.qieName} published it on their profile on ${formatDate(via.account.addedAt)}. Sellers add their own accounts, so check the account name when you pay`,
        };
      default:
        return { step: "compare", result: "pass", text: `${vendor.qieName} still resolves to the wallet that registered` };
    }
  }

  if (status === "close_match" && best) {
    if (best.reason === "poisoning") {
      return {
        step: "compare",
        result: "warn",
        text: `Starts and ends like ${best.vendor.qieName}'s address ${shortenAddress(best.value)}, but the middle is different`,
      };
    }
    const genuine = identifier.kind === "qieName" ? best.value : `@${best.value}`;
    return {
      step: "compare",
      result: "warn",
      text: `No exact match. It looks like ${genuine} (${best.vendor.qieName}): ${lowerFirst(best.explanation)}`,
    };
  }

  if (status === "unverified" && vendor) {
    return { step: "compare", result: "warn", text: `Found ${vendor.qieName}, but the verification is no longer active` };
  }

  if (identifier.kind === "address") {
    return { step: "compare", result: "info", text: "No verified seller has published this address" };
  }
  if (identifier.kind === "bankAccount") {
    const listedBy = verdict.listedBy ?? [];
    if (listedBy.length > 1) {
      return {
        step: "compare",
        result: "warn",
        text: `${plural(listedBy.length, "seller")} published it (${listedBy.map((v) => v.qieName).join(", ")}), so it doesn't identify one`,
      };
    }
    if (listedBy[0]) {
      return { step: "compare", result: "warn", text: `${listedBy[0].qieName} published this number at a different bank` };
    }
    return { step: "compare", result: "info", text: "No verified seller has published this account" };
  }
  return { step: "compare", result: "info", text: "No exact match, and it doesn't imitate a verified seller" };
}

function payoutsStep(vendor: VendorProfile): TraceStep {
  if (vendor.payouts.length === 0) {
    return { step: "payouts", result: "warn", text: `${vendor.qieName} hasn't published payout addresses on their QIE ID` };
  }
  return {
    step: "payouts",
    result: "pass",
    text: `Read ${plural(vendor.payouts.length, "payout address", "payout addresses")} from ${vendor.qieName}'s QIE ID`,
  };
}

/**
 * The steps behind a single-identifier verdict (from `checkIdentifier`), in the order the engine
 * takes them. Every line is derived from the same snapshot the verdict was read from.
 */
export function traceOf(verdict: Verdict, snapshot: RegistrySnapshot): TraceStep[] {
  const { identifier } = verdict;
  const read = readStep(identifier);
  if (verdict.status === "invalid") {
    return [{ ...read, result: "fail", text: verdict.headline }];
  }

  const steps: TraceStep[] = [read];
  const search = searchStep(identifier, snapshot);
  if (search) steps.push(search);
  steps.push(compareStep(verdict));

  const genuine = verdict.status === "match" ? verdict.vendor : verdict.suggestions[0]?.vendor;
  if (genuine?.nameCurrent && verdict.status !== "unverified") steps.push(payoutsStep(genuine));
  return steps;
}

/**
 * The step a payee check adds: `seller` is the verdict for who the buyer thinks they're paying,
 * `final` the result of `confirmPayee` for the same inputs.
 */
export function payeeStep(seller: Verdict, final: Verdict): TraceStep {
  if (seller.status !== "match" || !seller.vendor) {
    return { step: "payee", result: "info", text: "Didn't check the payment details, because the seller isn't verified" };
  }
  const name = seller.vendor.qieName;
  if (final.status === "invalid") return { step: "payee", result: "fail", text: final.headline };
  if (final.identifier.kind === "bankAccount") {
    if (final.status === "match") {
      return {
        step: "payee",
        result: "pass",
        text: `The bank account is on ${name}'s TrueVendor profile. ${name} added it themselves`,
      };
    }
    const listedBy = final.listedBy ?? [];
    const elsewhere = listedBy.find((v) => v.address !== seller.vendor!.address);
    const text = listedBy.some((v) => v.address === seller.vendor!.address)
      ? `${name} published this number at a different bank`
      : elsewhere
        ? `The bank account is on ${elsewhere.qieName}'s profile, not ${name}'s`
        : `The bank account isn't on ${name}'s TrueVendor profile`;
    return { step: "payee", result: "fail", text };
  }
  if (final.status === "match") {
    return { step: "payee", result: "pass", text: `The payment details are on ${name}'s QIE ID` };
  }
  const poisoned = final.suggestions[0];
  if (poisoned?.reason === "poisoning") {
    return {
      step: "payee",
      result: "fail",
      text: `The payment details copy the first and last characters of ${name}'s ${shortenAddress(poisoned.value)}`,
    };
  }
  return { step: "payee", result: "fail", text: `The payment details aren't on ${name}'s QIE ID` };
}

function lowerFirst(value: string): string {
  return value.charAt(0).toLowerCase() + value.slice(1);
}
