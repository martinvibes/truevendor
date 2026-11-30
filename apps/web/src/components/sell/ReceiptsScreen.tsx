"use client";

import { ActivityList, buildActivity, TradesUnavailable, useSentReceipts } from "./Activity";
import { ScreenHeader } from "./PageHandle";
import { ReceiptPanel } from "./ReceiptPanel";
import { useSeller } from "./SellerContext";

/** Create a receipt for a delivery, and follow the ones already sent. */
export function ReceiptsScreen() {
  const { address, profile, trades, tradesError, escrows } = useSeller();
  const { sent, add } = useSentReceipts(address);
  const now = Math.floor(Date.now() / 1000);
  const items = trades ? buildActivity(sent, trades, now, escrows ?? []) : null;

  return (
    <div className="space-y-8">
      <ScreenHeader title="Receipts" />
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <section className="min-w-0 space-y-3" aria-labelledby="new-receipt">
          <h2 id="new-receipt" className="display text-lg">
            New receipt
          </h2>
          <ReceiptPanel vendor={address} qieName={profile.qieName} onIssued={add} />
        </section>
        <section className="min-w-0 space-y-3" aria-labelledby="sent-receipts">
          <h2 id="sent-receipts" className="display text-lg">
            Sent
          </h2>
          {tradesError ? (
            <TradesUnavailable />
          ) : items === null ? (
            <div className="skeleton h-40" aria-label="Loading receipts" />
          ) : items.length === 0 ? (
            <p className="panel px-4 py-5 text-sm text-ink-soft">No receipts yet. Send one after each delivery.</p>
          ) : (
            <ActivityList items={items} now={now} />
          )}
        </section>
      </div>
    </div>
  );
}
