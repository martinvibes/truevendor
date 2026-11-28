import type { VerdictStatus } from "@truevendor/core";
import Link from "next/link";

import type { ApiVerdict } from "@/lib/api";

import { CharDiff } from "./CharDiff";
import { PayoutList } from "./PayoutList";
import { SignalList } from "./SignalList";

const BAND: Record<Exclude<VerdictStatus, "invalid">, { word: string; className: string }> = {
  match: { word: "Match", className: "bg-match text-on-match" },
  close_match: { word: "Close match", className: "bg-close text-on-close" },
  no_match: { word: "No match", className: "bg-no-match text-on-no-match" },
  unverified: { word: "Not verified", className: "bg-unverified text-on-unverified" },
};

export function VerdictView({ verdict }: { verdict: ApiVerdict }) {
  if (verdict.status === "invalid") {
    return (
      <div role="status" className="border-l-4 border-rule pl-4">
        <p className="font-semibold text-ink-strong">{verdict.headline}</p>
        <p className="mt-1 text-thread">{verdict.detail}</p>
      </div>
    );
  }

  const band = BAND[verdict.status];
  const top = verdict.suggestions[0];
  const vendor = verdict.vendor;

  return (
    <section aria-live="polite" aria-label="Result">
      <div className={`animate-verdict -mx-4 px-4 py-7 sm:mx-0 sm:rounded-2xl sm:px-8 sm:py-9 ${band.className}`}>
        <p className="wide text-4xl font-extrabold sm:text-5xl">{band.word}</p>
        <h2 className="mt-4 text-xl font-semibold text-balance">{verdict.headline}</h2>
        <p className="measure mt-2 opacity-90">{verdict.detail}</p>
      </div>

      <div className="mt-8 space-y-10">
        {top && verdict.input.value && (
          <div className="space-y-4">
            <CharDiff checked={verdict.input.value} genuine={top.value} mono={verdict.input.kind === "address"} />
            <Link
              href={top.profileUrl}
              className="inline-block font-semibold text-ink-strong underline underline-offset-4"
            >
              Open {top.qieName}&apos;s verified profile
            </Link>
          </div>
        )}

        {vendor && (verdict.status === "match" || verdict.status === "no_match") && (
          <div className="space-y-3">
            <h3 className="wide text-lg font-bold text-ink-strong">Pay {vendor.qieName} only here</h3>
            <PayoutList payouts={vendor.payouts} qieName={vendor.qieName} />
          </div>
        )}

        {verdict.signals.length > 0 && (
          <div className="space-y-3">
            <h3 className="wide text-lg font-bold text-ink-strong">What we know</h3>
            <SignalList signals={verdict.signals} />
          </div>
        )}

        {vendor && (
          <Link href={vendor.profileUrl} className="inline-block font-semibold text-ink-strong underline underline-offset-4">
            See {vendor.qieName}&apos;s full profile
          </Link>
        )}

        <p className="text-sm text-thread">
          Read from QIE Mainnet at block {Number(verdict.blockNumber).toLocaleString("en-US")}.
        </p>
      </div>
    </section>
  );
}
