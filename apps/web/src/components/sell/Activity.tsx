"use client";

import { formatDate, shortenAddress, type TradeView } from "@truevendor/core";
import { useEffect, useState } from "react";
import type { Address } from "viem";

import { ui } from "@/lib/ui";

import { Amount } from "./Amount";
import { readSentReceipts, saveSentReceipt, type SentReceipt } from "./localStore";
import { useSeller } from "./SellerContext";

export type ActivityStatus = "cosigned" | "disputed" | "waiting" | "expired";

/** One receipt the seller sent or one delivery a buyer co-signed, whichever is known. */
export interface ActivityItem {
  key: string;
  title: string;
  /** `null` when the amount wasn't shared. */
  amount: { value: bigint; currency: string } | null;
  at: number;
  status: ActivityStatus;
}

/** Receipts signed in this browser, kept in step with the ones added while the page is open. */
export function useSentReceipts(vendor: Address) {
  const [sent, setSent] = useState<SentReceipt[]>([]);
  useEffect(() => setSent(readSentReceipts(vendor)), [vendor]);
  return { sent, add: (receipt: SentReceipt) => setSent(saveSentReceipt(vendor, receipt)) };
}

/**
 * Co-signed deliveries from the chain, labelled with the description when this browser sent the
 * receipt, plus receipts still waiting for the buyer. Newest first.
 */
export function buildActivity(sent: readonly SentReceipt[], trades: readonly TradeView[], now: number): ActivityItem[] {
  const byHash = new Map(sent.map((r) => [r.orderHash.toLowerCase(), r]));
  const recorded = new Set(trades.map((t) => t.orderHash.toLowerCase()));
  const items: ActivityItem[] = trades.map((trade) => {
    const local = byHash.get(trade.orderHash.toLowerCase());
    return {
      key: `trade-${trade.id}`,
      title: local?.description ?? `Delivery to ${shortenAddress(trade.buyer)}`,
      amount: trade.amount > 0n ? { value: trade.amount, currency: trade.currency } : null,
      at: trade.recordedAt,
      status: trade.dispute === "open" ? "disputed" : "cosigned",
    };
  });
  for (const receipt of sent) {
    if (recorded.has(receipt.orderHash.toLowerCase())) continue;
    items.push({
      key: `sent-${receipt.orderHash}`,
      title: receipt.description,
      amount: { value: BigInt(receipt.amount), currency: receipt.currency },
      at: receipt.createdAt,
      status: receipt.deadline < now ? "expired" : "waiting",
    });
  }
  return items.sort((a, b) => b.at - a.at);
}

/** "Today", "Yesterday", "Mon", or a date. Days are UTC days, like `formatDate`, so the two agree. */
export function whenLabel(at: number, now: number): string {
  const ago = Math.floor(now / 86_400) - Math.floor(at / 86_400);
  if (ago <= 0) return "Today";
  if (ago === 1) return "Yesterday";
  if (ago < 7) return new Date(at * 1000).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
  return formatDate(at);
}

const STATUS: Record<ActivityStatus, { note: string; chip: string; label: string }> = {
  cosigned: { note: "buyer co-signed", chip: "chip-ok", label: "Co-signed" },
  disputed: { note: "buyer reported a problem", chip: "chip-bad", label: "Disputed" },
  waiting: { note: "sent to buyer", chip: "chip-wait", label: "Waiting" },
  expired: { note: "link expired", chip: "", label: "Expired" },
};

export function ActivityList({ items, now }: { items: readonly ActivityItem[]; now: number }) {
  return (
    <ul className="panel divide-y divide-line">
      {items.map((item) => {
        const status = STATUS[item.status];
        return (
          <li key={item.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3">
            <span className="truncate text-[0.92rem] font-semibold">{item.title}</span>
            <span className="justify-self-end text-[0.92rem] font-semibold">
              {item.amount ? <Amount amount={item.amount.value} currency={item.amount.currency} /> : "Not shared"}
            </span>
            <span className="truncate text-[0.8rem] text-ink-mute">
              {whenLabel(item.at, now)} · {status.note}
            </span>
            <span className="text-right">
              <span className={`chip ${status.chip} px-2 py-0.5 text-[0.72rem]`}>{status.label}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Shown where co-signed deliveries would be when reading them failed. */
export function TradesUnavailable() {
  const { refresh } = useSeller();
  return (
    <div className={`${ui.error} space-y-2`} role="alert">
      <p>Couldn&apos;t read your deliveries just now.</p>
      <button type="button" className={ui.link} onClick={refresh}>
        Try again
      </button>
    </div>
  );
}
