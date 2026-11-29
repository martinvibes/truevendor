import type { ApiPayout } from "@/lib/api";

import { NETWORK_LABEL, NetworkMark } from "./check/networks";
import { CopyButton } from "./CopyButton";

/** The only places a buyer should send money, read live from the seller's QIE ID. */
export function PayoutList({ payouts, qieName }: { payouts: ApiPayout[]; qieName: string }) {
  if (payouts.length === 0) {
    return (
      <p className="text-sm text-ink-soft">
        No payout addresses on {qieName}&apos;s QIE ID yet. Ask them to add one before you pay.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-line">
      {payouts.map((payout) => {
        const network = NETWORK_LABEL[payout.chain];
        return (
          <li key={`${payout.chain}:${payout.address}`} className="flex items-center gap-3 py-3">
            <NetworkMark chain={payout.chain} />
            <div className="min-w-0 flex-1">
              <p className="label text-[0.72rem] leading-tight">{network}</p>
              <p className="addr mt-0.5 text-[0.84rem]">{payout.address}</p>
            </div>
            <CopyButton value={payout.address} label={`Copy ${network} address`} iconOnly />
          </li>
        );
      })}
    </ul>
  );
}
