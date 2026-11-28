"use client";

import { useQuery } from "@tanstack/react-query";
import { formatAmount, formatDate, shortenAddress, tradeLogAbi, type TradeView } from "@truevendor/core";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { encodeFunctionData, type Address } from "viem";

import { DisputeThread } from "@/components/DisputeThread";
import { deployment } from "@/lib/config";
import { ui } from "@/lib/ui";
import { useReader } from "@/lib/useReader";
import { describeError, useSponsoredWrite } from "@/lib/useSponsoredWrite";

const MAX_REPLY_LENGTH = 280;
const SHOWN = 20;

/** The seller's co-signed deliveries, with a public reply box for any open dispute. */
export function DeliveriesPanel({ address, onChanged }: { address: Address; onChanged: () => void }) {
  const { reader } = useReader();
  const trades = useQuery({
    queryKey: ["trades", address],
    queryFn: () => reader!.loadTrades(address, SHOWN),
    enabled: reader !== null,
  });

  return (
    <section id="deliveries" className="scroll-mt-6 space-y-5" aria-labelledby="deliveries-title">
      <h2 id="deliveries-title" className={ui.sectionTitle}>
        Confirmed deliveries
      </h2>
      {trades.isPending ? (
        <p className="text-thread">Loading deliveries…</p>
      ) : trades.isError ? (
        <div className={`${ui.error} space-y-2`}>
          <p>Couldn&apos;t read your deliveries just now.</p>
          <button type="button" className={ui.link} onClick={() => trades.refetch()}>
            Try again
          </button>
        </div>
      ) : trades.data.length === 0 ? (
        <p className="measure">
          None yet. After each order, send the buyer a receipt link. When they confirm, the delivery shows here and
          counts on your public record.
        </p>
      ) : (
        <ul className="divide-y divide-rule border-y border-rule">
          {trades.data.map((trade) => (
            <DeliveryRow
              key={trade.id}
              trade={trade}
              onReplied={() => {
                void trades.refetch();
                onChanged();
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function DeliveryRow({ trade, onReplied }: { trade: TradeView; onReplied: () => void }) {
  return (
    <li className="space-y-4 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="font-semibold text-ink-strong">
          {trade.amount > 0n ? formatAmount(trade.amount, trade.currency) : "Amount not shared"}
        </p>
        {trade.dispute === "open" && <p className="text-sm font-semibold text-danger">Open dispute</p>}
        {trade.dispute === "withdrawn" && <p className={ui.hint}>Dispute withdrawn</p>}
      </div>
      <p className={ui.hint}>
        Confirmed {formatDate(trade.recordedAt)} by <span className="font-mono">{shortenAddress(trade.buyer)}</span>
      </p>
      {trade.dispute === "open" && (
        <>
          <DisputeThread reason={trade.reason} response={trade.response} seller="You" />
          <ReplyForm tradeId={trade.id} hasReply={trade.response !== ""} onReplied={onReplied} />
        </>
      )}
    </li>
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
        <p id={`${id}-hint`} className={`${ui.hint} mt-1`}>
          Public and permanent. The buyer sees it on their receipt page, and only they can withdraw the dispute.{" "}
          {MAX_REPLY_LENGTH - text.length} characters left.
        </p>
      </div>
      <button type="button" className={ui.primary} disabled={busy || !text.trim()} onClick={submit}>
        {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
        Post reply
      </button>
      {error && <p className={ui.error}>{error}</p>}
    </div>
  );
}
