"use client";

import { formatDate, tradeLogAbi, type TradeView } from "@truevendor/core";
import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { encodeFunctionData, isAddressEqual } from "viem";

import { DisputeThread } from "@/components/DisputeThread";
import { WalletGate } from "@/components/wallet/WalletGate";
import { deployment } from "@/lib/config";
import { ui } from "@/lib/ui";
import { describeError, useSponsoredWrite } from "@/lib/useSponsoredWrite";

const MAX_REASON_LENGTH = 280;

/** After a delivery is recorded, the buyer can flag a problem on the seller's public record. */
export function DisputePanel({ trade, sellerName }: { trade: TradeView; sellerName: string }) {
  const { id: tradeId, buyer, dispute, disputeClosesAt } = trade;
  const windowOpen = Date.now() / 1000 < disputeClosesAt;

  if (dispute === "withdrawn") {
    return (
      <section className="space-y-4" aria-labelledby="problem">
        <h2 id="problem" className="wide text-xl font-bold text-ink-strong">
          Problem withdrawn
        </h2>
        <p className="measure">The buyer reported a problem with this order, then withdrew it.</p>
        <DisputeThread reason={trade.reason} response={trade.response} seller={sellerName} />
      </section>
    );
  }
  if (dispute === "none" && !windowOpen) {
    return <p className="text-thread">Problems could be reported until {formatDate(disputeClosesAt)}.</p>;
  }

  return (
    <section className="space-y-4" aria-labelledby="problem">
      <h2 id="problem" className="wide text-xl font-bold text-ink-strong">
        {dispute === "open" ? "Problem reported" : "Something wrong with this order?"}
      </h2>
      <p className="measure">
        {dispute === "open"
          ? `This order shows as disputed on ${sellerName}'s record. If they've made it right, withdraw it.`
          : `If the item was faulty or not as described, report it. It shows as an open dispute on ${sellerName}'s public record until you withdraw it. You can report until ${formatDate(disputeClosesAt)}.`}
      </p>
      {dispute === "open" && <DisputeThread reason={trade.reason} response={trade.response} seller={sellerName} />}
      <WalletGate intro={<p className="measure">Only the buyer&apos;s wallet can do this.</p>}>
        {(address) =>
          isAddressEqual(address, buyer) ? (
            <DisputeActions tradeId={tradeId} open={dispute === "open"} />
          ) : (
            <p className={ui.error}>Only the buyer who confirmed this delivery can change its dispute.</p>
          )
        }
      </WalletGate>
    </section>
  );
}

function DisputeActions({ tradeId, open }: { tradeId: number; open: boolean }) {
  const router = useRouter();
  const send = useSponsoredWrite();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!deployment) return;
    setBusy(true);
    setError(null);
    try {
      const data = open
        ? encodeFunctionData({ abi: tradeLogAbi, functionName: "withdrawDispute", args: [BigInt(tradeId)] })
        : encodeFunctionData({ abi: tradeLogAbi, functionName: "openDispute", args: [BigInt(tradeId), reason.trim()] });
      await send(deployment.tradeLog, data);
      router.refresh();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {!open && (
        <div>
          <label htmlFor="reason" className={ui.label}>
            What went wrong
          </label>
          <textarea
            id="reason"
            value={reason}
            maxLength={MAX_REASON_LENGTH}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder="Gown arrived in size 10, not 12. Seller stopped replying."
            aria-describedby="reason-hint"
            className={`${ui.input} mt-2`}
          />
          <p id="reason-hint" className={`${ui.hint} mt-1`}>
            Public and permanent. Describe the problem, not the person. {MAX_REASON_LENGTH - reason.length} characters
            left.
          </p>
        </div>
      )}
      <button type="button" className={open ? ui.secondary : ui.primary} disabled={busy || (!open && !reason.trim())} onClick={submit}>
        {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
        {open ? "Withdraw my dispute" : "Report a problem"}
      </button>
      {error && <p className={ui.error}>{error}</p>}
    </div>
  );
}
