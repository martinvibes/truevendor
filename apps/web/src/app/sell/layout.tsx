import type { Metadata } from "next";

import { SellerApp } from "@/components/sell/SellerApp";

export const metadata: Metadata = {
  title: { default: "For sellers", template: "%s | TrueVendor for sellers" },
  description: "Verify your Instagram, TikTok and WhatsApp pages so buyers can check it's really you before they pay.",
};

/** The seller app: the wallet gate, first-run setup and the shell live here, so every route shares them. */
export default function SellLayout({ children }: { children: React.ReactNode }) {
  return <SellerApp>{children}</SellerApp>;
}
