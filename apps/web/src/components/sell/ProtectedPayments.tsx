"use client";

import { formatAmount, formatDate, PROTECTED_CURRENCY, shortenAddress, type EscrowStatus } from "@truevendor/core";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";

import { deployment } from "@/lib/config";
import type { SellerEscrow } from "@/lib/sellerTasks";
import { ui } from "@/lib/ui";
import { describeError, useProtectedPay, type ProtectedPayActions } from "@/lib/useSponsoredWrite";

import { useSentReceipts } from "./Activity";
import { Amount } from "./Amount";
import { ReplyForm, SellerDisputeThread } from "./ReplyForm";
import { useSeller } from "./SellerContext";

const CONFIRM = "flex flex-wrap items-center gap-3 rounded-[12px] border border-line bg-surface-2 px-4 py-3";

const CHIP: Record<EscrowStatus, { label: string; className: string }> = {
  none: { label: "Not paid", className: "" },
  funded: { label: "Held", className: "chip-wait" },
  disputed: { label: "Disputed", className: "chip-bad" },
  confirmed: { label: "Confirmed", className: "chip-ok" },
  claimed: { label: "Released", className: "chip-ok" },
  refunded: { label: "Refunded", className: "" },
  resolved: { label: "Split", className: "" },
};

const qusdc = (amount: bigint) => formatAmount(amount, PROTECTED_CURRENCY);
const needsSeller = (e: SellerEscrow) => e.status === "disputed" || e.claimable;

/**
 * Payments buyers made through protected links. A frozen one gets the buyer's reason, a reply box
 * and a full refund; a held one past its release time can be claimed. The rest are history.
 */
export function ProtectedPayments() {
  const { address, escrows, escrowsError, refresh } = useSeller();
  const pp = useProtectedPay();
  const { sent } = useSentReceipts(address);
  const [notice, setNotice] = useState<string | null>(null);

  if (!deployment?.protectedPay || escrows?.length === 0) return null;

  const described = new Map(sent.map((r) => [r.orderHash.toLowerCase(), r.description]));
  const title = (e: SellerEscrow) => described.get(e.orderHash.toLowerCase());
  const open = escrows?.filter(needsSeller) ?? [];
  const rest = escrows?.filter((e) => !needsSeller(e)) ?? [];
  const settled = (message: string) => {
    setNotice(message);
    refresh();
  };

  return (
    <section className="space-y-3" aria-labelledby="protected-title">
      <h2 id="protected-title" className="display text-lg">
        Protected payments
      </h2>
      <div aria-live="polite" className="empty:hidden">
        {notice && (
          <p className={ui.success} role="status">
            {notice}
          </p>
        )}
      </div>
      {escrowsError ? (
        <div className={`${ui.error} space-y-2`} role="alert">
          <p>Couldn&apos;t read your protected payments just now.</p>
          <button type="button" className={ui.link} onClick={refresh}>
            Try again
          </button>
        </div>
      ) : escrows === null ? (
        <div className="skeleton h-32" aria-label="Loading protected payments" />
      ) : (
        <>
          {open.length > 0 && (
            <ul className="space-y-3">
              {open.map((escrow) => (
                <li key={escrow.id} className="panel-strong space-y-4 p-4 sm:p-5">
                  <EscrowSummary escrow={escrow} title={title(escrow)} />
                  {pp && escrow.status === "disputed" && (
                    <FrozenActions escrow={escrow} pp={pp} onReplied={refresh} onRefunded={settled} />
                  )}
                  {pp && escrow.claimable && <ClaimAction escrow={escrow} pp={pp} onClaimed={settled} />}
                </li>
              ))}
            </ul>
          )}
          {rest.length > 0 && (
            <ul className="panel divide-y divide-line">
              {rest.map((escrow) => (
                <li key={escrow.id} className="px-4 py-3.5 sm:px-5">
                  <EscrowSummary escrow={escrow} title={title(escrow)} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/** "Claim from 13 Dec 2026", "Refunded 29 Nov 2026", … */
function whenText(e: SellerEscrow): string {
  const amount = BigInt(e.amount);
  switch (e.status) {
    case "funded":
      return e.claimable ? `Held since ${formatDate(e.fundedAt)}` : `Claim from ${formatDate(e.releaseAfter)}`;
    case "disputed":
      return `Paid ${formatDate(e.fundedAt)}`;
    case "confirmed":
      return `Confirmed ${formatDate(e.closedAt)}`;
    case "claimed":
      return `Claimed ${formatDate(e.closedAt)}`;
    case "refunded":
      return `Refunded ${formatDate(e.closedAt)}`;
    case "resolved": {
      const back = BigInt(e.refunded);
      const share = back === 0n ? "all to you" : back === amount ? "all back to them" : `${qusdc(amount - back)} to you`;
      return `Split ${formatDate(e.closedAt)}, ${share}`;
    }
    default:
      return "Not paid yet";
  }
}

function EscrowSummary({ escrow, title }: { escrow: SellerEscrow; title: string | undefined }) {
  const chip = escrow.claimable ? { label: "Ready to claim", className: "chip-ok" } : CHIP[escrow.status];
  const amount = BigInt(escrow.amount);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1">
      <p className="truncate font-semibold">{title ?? <Amount amount={amount} currency={PROTECTED_CURRENCY} />}</p>
      <span className="text-right">
        <span className={`chip ${chip.className}`}>{chip.label}</span>
      </span>
      <p className="col-span-2 truncate text-sm text-ink-mute">
        {title && (
          <>
            <Amount amount={amount} currency={PROTECTED_CURRENCY} className="font-medium text-ink-soft" />
            {" · "}
          </>
        )}
        {whenText(escrow)} · by <span className="font-mono">{shortenAddress(escrow.buyer)}</span>
      </p>
    </div>
  );
}

function FrozenActions({
  escrow,
  pp,
  onReplied,
  onRefunded,
}: {
  escrow: SellerEscrow;
  pp: ProtectedPayActions;
  onReplied: () => void;
  onRefunded: (message: string) => void;
}) {
  const amount = qusdc(BigInt(escrow.amount));
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refund() {
    setBusy(true);
    setError(null);
    try {
      await pp.refund(escrow.id);
      onRefunded(`Refunded ${amount} to ${shortenAddress(escrow.buyer)}.`);
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  }

  return (
    <>
      <SellerDisputeThread reason={escrow.reason} response={escrow.response} />
      <ReplyForm
        id={`escrow-reply-${escrow.id}`}
        hasReply={escrow.response !== ""}
        hint="Public. They can release it, or a reviewer splits it."
        send={(text) => pp.respond(escrow.id, text)}
        onReplied={onReplied}
      />
      <div className="space-y-3 border-t border-line pt-4">
        {confirming ? (
          <div role="group" aria-label="Confirm refund" className={CONFIRM}>
            <p className="num min-w-0 flex-1 basis-56 text-sm font-medium">
              {amount} goes back to them. You can&apos;t undo this.
            </p>
            <div className="flex gap-2">
              <button type="button" className={`${ui.danger} btn-sm`} disabled={busy} onClick={refund}>
                {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                Refund {amount}
              </button>
              <button type="button" className={ui.secondarySm} disabled={busy} onClick={() => setConfirming(false)}>
                Keep it
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" className={ui.secondary} onClick={() => setConfirming(true)}>
              Refund in full
            </button>
            <p className={ui.hint}>Free. You only sign.</p>
          </div>
        )}
        {error && (
          <p className={ui.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </>
  );
}

function ClaimAction({
  escrow,
  pp,
  onClaimed,
}: {
  escrow: SellerEscrow;
  pp: ProtectedPayActions;
  onClaimed: (message: string) => void;
}) {
  const amount = qusdc(BigInt(escrow.amount));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function claim() {
    setBusy(true);
    setError(null);
    try {
      await pp.claim(escrow.id);
      onClaimed(`Claimed ${amount}. It's in your wallet.`);
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="num text-sm text-ink-soft">The protection window closed on {formatDate(escrow.releaseAfter)}.</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className={ui.primary} disabled={busy} onClick={claim}>
          {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Claim payment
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
