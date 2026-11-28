import type { Metadata } from "next";

import { AttesterConsole } from "@/components/attest/AttesterConsole";

export const metadata: Metadata = {
  title: "Attester console",
  description: "Review sellers' requests to verify their pages.",
  robots: { index: false, follow: false },
};

export default function AttestPage() {
  return (
    <div className="space-y-8 pt-10 sm:pt-16">
      <div className="space-y-3">
        <h1 className="wide text-4xl leading-[0.95] font-extrabold text-ink-strong">Attester console</h1>
        <p className="measure">
          Check each seller&apos;s code on the page they claim, then approve or reject. Decisions are signed by your
          wallet and public on QIE Mainnet.
        </p>
      </div>
      <AttesterConsole />
    </div>
  );
}
