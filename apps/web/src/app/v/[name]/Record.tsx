import { formatAmount, formatDate, plural, shortenAddress, type TrackRecord } from "@truevendor/core";
import { Suspense } from "react";
import type { Address } from "viem";

import { DisputeThread } from "@/components/DisputeThread";
import { getReader } from "@/server/chain";

const SHOWN = 20;

/** The co-signed record: what buyers confirmed on-chain, and every dispute with both sides of it. */
export function Record({ address, qieName, record }: { address: Address; qieName: string; record: TrackRecord }) {
  const past = record.totalDisputes - record.openDisputes;
  return (
    <section className="panel p-4 sm:p-6" aria-labelledby="record">
      <h2 id="record" className="display text-lg">
        Their record
      </h2>
      <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat value={record.trades} label="Co-signed deliveries" />
        <Stat value={record.distinctBuyers} label={record.distinctBuyers === 1 ? "Buyer" : "Buyers"} />
        <Stat value={record.openDisputes} label="Open disputes" alert={record.openDisputes > 0} />
        <Stat value={past} label="Past disputes" />
      </dl>
      {record.totalDisputes > 0 && (
        <Suspense fallback={<DisputesSkeleton />}>
          <Disputes address={address} qieName={qieName} />
        </Suspense>
      )}
    </section>
  );
}

function Stat({ value, label, alert = false }: { value: number; label: string; alert?: boolean }) {
  return (
    <div className="flex flex-col-reverse rounded-[12px] border border-line bg-surface-2 px-3.5 py-3">
      <dt className="mt-1 text-[0.8rem] leading-tight text-ink-soft">{label}</dt>
      <dd className={`display num text-2xl ${alert ? "text-no-match" : "text-ink"}`}>{value.toLocaleString("en-US")}</dd>
    </div>
  );
}

async function Disputes({ address, qieName }: { address: Address; qieName: string }) {
  const trades = await getReader()
    .loadTrades(address, SHOWN)
    .catch(() => null);
  if (!trades) return <p className="mt-5 text-sm text-ink-soft">Couldn&apos;t load the disputes just now.</p>;

  // Open disputes first, then withdrawn ones; each group newest first.
  const disputed = [...trades.filter((t) => t.dispute === "open"), ...trades.filter((t) => t.dispute === "withdrawn")];
  if (disputed.length === 0) return null;

  return (
    <div className="mt-6 space-y-3">
      <h3 className="label font-sans tracking-normal">{plural(disputed.length, "dispute")} from buyers</h3>
      <ul className="space-y-5">
        {disputed.map((trade) => (
          <li key={trade.id} className="space-y-2.5">
            <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-ink-soft">
              <span className={trade.dispute === "open" ? "chip chip-bad" : "chip"}>
                {trade.dispute === "open" ? "Open" : "Withdrawn"}
              </span>
              {trade.amount > 0n && <span className="num font-semibold text-ink">{formatAmount(trade.amount, trade.currency)}</span>}
              <span className="num">Delivered {formatDate(trade.recordedAt)}</span>
              <span className="font-mono text-[0.8rem] text-ink-mute">{shortenAddress(trade.buyer)}</span>
            </p>
            <DisputeThread reason={trade.reason} response={trade.response} seller={qieName} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function DisputesSkeleton() {
  return (
    <div className="mt-6 space-y-2.5" aria-label="Loading disputes">
      <span className="skeleton block h-4 w-40" />
      <span className="skeleton block h-16 w-full" />
      <span className="skeleton block h-12 w-full" />
    </div>
  );
}
