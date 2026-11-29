"use client";

import { formatDate, shortenAddress, tradeLogAbi, type TradeView } from "@truevendor/core";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { encodeFunctionData } from "viem";

import { DisputeThread } from "@/components/DisputeThread";
import { deployment } from "@/lib/config";
import { ui } from "@/lib/ui";
import { describeError, useSponsoredWrite } from "@/lib/useSponsoredWrite";

import { TradesUnavailable, useSentReceipts } from "./Activity";
import { Amount } from "./Amount";
import { ScreenHeader } from "./PageHandle";
import { TRADES_SHOWN, useSeller } from "./SellerContext";

const MAX_REPLY_LENGTH = 280;

/** The seller's co-signed deliveries, open disputes first, with a public reply box for each. */
export function DeliveriesScreen() {
  const { address, profile, trades, tradesError, refresh } = useSeller();
  const { sent } = useSentReceipts(address);
  const described = new Map(sent.map((r) => [r.orderHash.toLowerCase(), r.description]));
  const disputes = trades?.filter((t) => t.dispute === "open") ?? [];
  const others = trades?.filter((t) => t.dispute !== "open") ?? [];
  const title = (t: TradeView) => described.get(t.orderHash.toLowerCase());

  return (
    <div className="space-y-8">
      <ScreenHeader title="Deliveries">
        <span className="chip num">
          {profile.record.trades.toLocaleString("en-US")} co-signed
          {profile.record.trades > TRADES_SHOWN && ` · latest ${TRADES_SHOWN} shown`}
        </span>
      </ScreenHeader>

      {tradesError ? (
        <TradesUnavailable />
      ) : trades === null ? (
        <div className="skeleton h-48" aria-label="Loading deliveries" />
      ) : trades.length === 0 ? (
        <p className="panel px-4 py-5 text-sm text-ink-soft">
          None yet. When a buyer co-signs your receipt, the delivery shows here.
        </p>
      ) : (
        <>
          {disputes.length > 0 && (
            <section className="space-y-3" aria-labelledby="disputes">
              <h2 id="disputes" className="display text-lg">
                Open disputes
              </h2>
              <ul className="space-y-3">
                {disputes.map((trade) => (
                  <li key={trade.id} className="panel-strong space-y-4 p-4 sm:p-5">
                    <DeliverySummary trade={trade} title={title(trade)} />
                    <DisputeThread reason={trade.reason} response={trade.response} seller="You" />
                    <ReplyForm tradeId={trade.id} hasReply={trade.response !== ""} onReplied={refresh} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {others.length > 0 && (
            <section className="space-y-3" aria-labelledby="cosigned">
              <h2 id="cosigned" className="display text-lg">
                Co-signed
              </h2>
              <ul className="panel divide-y divide-line">
                {others.map((trade) => (
                  <li key={trade.id} className="px-4 py-3.5 sm:px-5">
                    <DeliverySummary trade={trade} title={title(trade)} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function DeliverySummary({ trade, title }: { trade: TradeView; title: string | undefined }) {
  const chip =
    trade.dispute === "open"
      ? { className: "chip-bad", label: "Open dispute" }
      : trade.dispute === "withdrawn"
        ? { className: "", label: "Dispute withdrawn" }
        : { className: "chip-ok", label: "Co-signed" };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1">
      <p className="truncate font-semibold">
        {title ?? (trade.amount > 0n ? <Amount amount={trade.amount} currency={trade.currency} /> : "Amount not shared")}
      </p>
      <span className="text-right">
        <span className={`chip ${chip.className}`}>{chip.label}</span>
      </span>
      <p className="col-span-2 truncate text-sm text-ink-mute">
        {title && trade.amount > 0n && (
          <>
            <Amount amount={trade.amount} currency={trade.currency} className="font-medium text-ink-soft" />
            {" · "}
          </>
        )}
        <time dateTime={new Date(trade.recordedAt * 1000).toISOString()}>{formatDate(trade.recordedAt)}</time> · by{" "}
        <span className="font-mono">{shortenAddress(trade.buyer)}</span>
      </p>
    </div>
  );
}

function ReplyForm({ tradeId, hasReply, onReplied }: { tradeId: number; hasReply: boolean; onReplied: () => void }) {
  const send = useSponsoredWrite();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `reply-${tradeId}`;

  async function submit() {
    if (!deployment) return;
    setBusy(true);
    setError(null);
    try {
      await send(
        deployment.tradeLog,
        encodeFunctionData({ abi: tradeLogAbi, functionName: "respond", args: [BigInt(tradeId), text.trim()] }),
      );
      setText("");
      onReplied();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={id} className={ui.label}>
          {hasReply ? "Update your reply" : "Reply to the buyer"}
        </label>
        <textarea
          id={id}
          value={text}
          maxLength={MAX_REPLY_LENGTH}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          placeholder="Sorry about the size. A size 12 went out today with GIG Logistics, tracking GIG-4471."
          aria-describedby={`${id}-hint`}
          className={`${ui.input} mt-2`}
        />
        <p id={`${id}-hint`} className={`${ui.hint} mt-1.5`}>
          Public and permanent. Only the buyer can withdraw the dispute.{" "}
          <span className="num">{MAX_REPLY_LENGTH - text.length}</span> characters left.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className={ui.primary} disabled={busy || !text.trim()} onClick={submit}>
          {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Post reply
        </button>
        <p className={ui.hint}>Free. You only sign.</p>
      </div>
      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
