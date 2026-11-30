"use client";

import { formatDate, shortenAddress, tradeLogAbi, type TradeView } from "@truevendor/core";
import { encodeFunctionData } from "viem";

import { deployment } from "@/lib/config";
import { useSponsoredWrite } from "@/lib/useSponsoredWrite";

import { TradesUnavailable, useSentReceipts } from "./Activity";
import { Amount } from "./Amount";
import { ScreenHeader } from "./PageHandle";
import { ProtectedPayments } from "./ProtectedPayments";
import { ReplyForm, SellerDisputeThread } from "./ReplyForm";
import { TRADES_SHOWN, useSeller } from "./SellerContext";

/**
 * Protected payments that need the seller first, then co-signed deliveries with open disputes on
 * top, each with a public reply box.
 */
export function DeliveriesScreen() {
  const { address, profile, trades, tradesError, refresh } = useSeller();
  const send = useSponsoredWrite();
  const reply = async (tradeId: number, text: string) => {
    if (!deployment) throw new Error("TrueVendor isn't set up on this network.");
    const data = encodeFunctionData({ abi: tradeLogAbi, functionName: "respond", args: [BigInt(tradeId), text] });
    return send(deployment.tradeLog, data);
  };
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

      <ProtectedPayments />

      {tradesError ? (
        <TradesUnavailable />
      ) : trades === null ? (
        <div className="skeleton h-48" aria-label="Loading deliveries" />
      ) : trades.length === 0 ? (
        <p className="panel px-4 py-5 text-sm text-ink-soft">
          No co-signed deliveries yet. When a buyer confirms one, it shows here.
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
                    <SellerDisputeThread reason={trade.reason} response={trade.response} />
                    <ReplyForm
                      id={`reply-${trade.id}`}
                      hasReply={trade.response !== ""}
                      hint="Public and permanent. Only the buyer can withdraw the dispute."
                      send={(text) => reply(trade.id, text)}
                      onReplied={refresh}
                    />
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
