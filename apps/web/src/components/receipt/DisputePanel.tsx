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
      <section className="panel space-y-4 p-5 sm:p-6" aria-labelledby="problem">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="problem" className="display text-lg">
            Problem withdrawn
          </h2>
          <span className="chip">Withdrawn</span>
        </div>
        <p className="text-ink-soft">The buyer reported a problem, then withdrew it.</p>
        <DisputeThread reason={trade.reason} response={trade.response} seller={sellerName} />
      </section>
    );
  }
  if (dispute === "none" && !windowOpen) {
    return <p className="num text-sm text-ink-soft">Problems could be reported until {formatDate(disputeClosesAt)}.</p>;
  }

  const open = dispute === "open";
  return (
    <section className={`panel space-y-4 p-5 sm:p-6 ${open ? "border-no-match/45" : ""}`} aria-labelledby="problem">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="problem" className="display text-lg">
          {open ? "Problem reported" : "Something wrong?"}
        </h2>
        {open && <span className="chip chip-bad">Open dispute</span>}
      </div>
      <p className="num text-ink-soft">
        {open
          ? `It shows on ${sellerName}'s record. If they've made it right, withdraw it.`
          : `Report it by ${formatDate(disputeClosesAt)}. It shows on ${sellerName}'s public record until you withdraw it.`}
      </p>
      {open && <DisputeThread reason={trade.reason} response={trade.response} seller={sellerName} />}
      <WalletGate intro={<p className="text-sm text-ink-soft">Only the buyer&apos;s wallet can do this.</p>}>
        {(address) =>
          isAddressEqual(address, buyer) ? (
            <DisputeActions tradeId={tradeId} open={open} />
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
          <p id="reason-hint" className={`${ui.hint} num mt-1.5`}>
            Public and permanent. Describe the problem, not the person. {MAX_REASON_LENGTH - reason.length} left.
          </p>
        </div>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
        <button type="button" className={ui.secondary} disabled={busy || (!open && !reason.trim())} onClick={submit}>
          {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {open ? "Withdraw my dispute" : "Report a problem"}
        </button>
        <p className="text-sm text-ink-soft">Free. You only sign.</p>
      </div>
      {error && <p className={ui.error}>{error}</p>}
    </div>
  );
}
