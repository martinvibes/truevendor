import { OG_SIZE, siteCard } from "@/server/og";

export const alt = "TrueVendor: check an Instagram, TikTok or WhatsApp seller before you pay";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return siteCard();
}
