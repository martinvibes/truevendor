import { PLATFORM_INFO, plural, type VendorProfile } from "@truevendor/core";

import { ogCard, OG_SIZE, siteCard } from "@/server/og";
import { vendorByName } from "@/server/vendorByName";

export const alt = "Seller check on TrueVendor";
export const size = OG_SIZE;
export const contentType = "image/png";

/**
 * Unknown names get a warning that doesn't repeat the name, so a copycat can't share
 * `/v/<their-name>` and get a branded card for it.
 */
const warningCard = (eyebrow: string, line: string) =>
  ogCard({
    tone: "warning",
    eyebrow,
    title: "Don't pay up front.",
    lines: [line],
    footer: "Check any seller on TrueVendor before you pay.",
  });

function pagesLine(vendor: VendorProfile): string {
  const pages = vendor.bindings
    .filter((b) => b.active)
    .map((b) => (b.platform === "whatsapp" ? "WhatsApp" : `${PLATFORM_INFO[b.platform].label} @${b.display}`));
  if (pages.length === 0) return "No pages verified yet";
  return pages.slice(0, 2).join(", ") + (pages.length > 2 ? ` and ${pages.length - 2} more` : "");
}

export default async function Image({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const lookup = await vendorByName(name).catch(() => null);
  if (!lookup) return siteCard();

  const { vendor } = lookup;
  if (!vendor) return warningCard("Not a verified seller", "This link doesn't belong to a verified TrueVendor seller.");
  if (!vendor.nameCurrent) {
    return warningCard("Seller must re-verify", `${vendor.qieName} now points to a different wallet.`);
  }

  const lines = [pagesLine(vendor)];
  if (vendor.record.trades > 0) lines.push(plural(vendor.record.trades, "co-signed delivery", "co-signed deliveries"));
  return ogCard({ eyebrow: "Verified seller", title: vendor.qieName, lines });
}
