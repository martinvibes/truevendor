import type { ApiPayout } from "@/lib/api";

import { CopyButton } from "./CopyButton";

/** The only places a buyer should send money, read live from the seller's QIE ID. */
export function PayoutList({ payouts, qieName }: { payouts: ApiPayout[]; qieName: string }) {
  if (payouts.length === 0) {
    return (
      <p className="text-thread">
        {qieName} hasn&apos;t published payout addresses on their QIE ID yet. Ask them to add one before you pay
        on-chain.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-rule border-y border-rule">
      {payouts.map((payout) => (
        <li key={`${payout.chain}:${payout.address}`} className="flex items-center gap-3 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-thread">{payout.chainLabel}</p>
            <p className="font-mono text-[0.95rem] break-all text-ink-strong">{payout.address}</p>
          </div>
          <CopyButton value={payout.address} />
        </li>
      ))}
    </ul>
  );
}
