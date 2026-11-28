import type { Metadata } from "next";

import { SellerDashboard } from "@/components/sell/SellerDashboard";

export const metadata: Metadata = {
  title: "For sellers",
  description: "Verify your Instagram, TikTok and WhatsApp pages so buyers can check it's really you before they pay.",
};

export default function SellPage() {
  return (
    <div className="space-y-8 pt-10 sm:pt-16">
      <div>
        <h1 className="wide text-4xl leading-[0.95] font-extrabold text-ink-strong sm:text-5xl">
          Let buyers check it&apos;s really you.
        </h1>
      </div>
      <SellerDashboard />
    </div>
  );
}
