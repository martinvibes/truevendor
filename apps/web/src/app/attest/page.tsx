import type { Metadata } from "next";

import { AttesterConsole } from "@/components/attest/AttesterConsole";

export const metadata: Metadata = {
  title: "Attester console",
  description: "Review sellers' requests to verify their pages, and settle frozen payments.",
  robots: { index: false, follow: false },
};

export default function AttestPage() {
  return (
    <div className="wrap py-10 sm:py-14">
      <div className="mx-auto max-w-[920px] space-y-8">
        <header className="space-y-2">
          <h1 className="display text-[clamp(1.9rem,5vw,2.6rem)]">Attester console</h1>
          <p className="text-ink-soft">Check the code on their page, or settle a frozen payment. Your wallet signs it on QIE Mainnet.</p>
        </header>
        <AttesterConsole />
      </div>
    </div>
  );
}
