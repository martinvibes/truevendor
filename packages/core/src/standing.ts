import { daysBetween, formatDate, plural } from "./format";
import { PLATFORM_INFO } from "./platforms";
import type { VendorProfile } from "./types";

export type SignalTone = "positive" | "neutral" | "caution" | "danger";

export interface Signal {
  tone: SignalTone;
  label: string;
}

/** Sellers younger than this are flagged as new. */
export const NEW_SELLER_DAYS = 30;

/**
 * Facts about a vendor a buyer should weigh, phrased as evidence rather than judgement:
 * TrueVendor never labels anyone "safe" or "a scammer". It reports who controls the account
 * and what co-signed history exists.
 */
export function vendorSignals(vendor: VendorProfile, now: number): Signal[] {
  const signals: Signal[] = [];

  if (vendor.qieName && vendor.nameCurrent) {
    signals.push({ tone: "positive", label: `QIE ID ${vendor.qieName} confirmed live on QIE Mainnet` });
  } else {
    signals.push({ tone: "danger", label: "This seller's QIE ID no longer points to their wallet" });
  }

  const ageDays = daysBetween(vendor.registeredAt, now);
  if (ageDays < NEW_SELLER_DAYS) {
    signals.push({
      tone: "caution",
      label: `New seller — verified ${ageDays === 0 ? "today" : `${plural(ageDays, "day")} ago`}`,
    });
  } else {
    signals.push({ tone: "neutral", label: `Verified seller since ${formatDate(vendor.registeredAt)}` });
  }

  const { trades, distinctBuyers, openDisputes, totalDisputes } = vendor.record;
  if (trades === 0) {
    signals.push({ tone: "neutral", label: "No co-signed deliveries yet" });
  } else {
    signals.push({
      tone: "positive",
      label: `${plural(trades, "co-signed delivery", "co-signed deliveries")} from ${plural(distinctBuyers, "buyer")}`,
    });
  }

  if (openDisputes > 0) {
    signals.push({ tone: "danger", label: `${plural(openDisputes, "open dispute")} from buyers` });
  } else if (totalDisputes > 0) {
    signals.push({ tone: "neutral", label: `${plural(totalDisputes, "past dispute")}, all withdrawn` });
  }

  const active = vendor.bindings.filter((b) => b.active);
  if (active.length > 0) {
    const channels = [...new Set(active.map((b) => PLATFORM_INFO[b.platform].label))].join(", ");
    signals.push({ tone: "positive", label: `Proved control of ${channels}` });
  }

  return signals;
}
