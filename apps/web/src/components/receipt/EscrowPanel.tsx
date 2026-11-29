"use client";

import { formatDate, shortenAddress } from "@truevendor/core";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { isAddressEqual } from "viem";

import { DisputeThread } from "@/components/DisputeThread";
import { QieLogo } from "@/components/QieLogo";
import { WalletGate } from "@/components/wallet/WalletGate";
import type { ApiEscrow } from "@/lib/api";
import { ui } from "@/lib/ui";
import { describeError, useProtectedPay } from "@/lib/useSponsoredWrite";

import { EscrowTrack, type EscrowStage } from "./EscrowTrack";
import { qieText, qusdcText } from "./tokens";

const MAX_REASON_LENGTH = 280;

/** A paid protected order: held until the buyer confirms, frozen by a dispute, or settled. */
export function EscrowPanel({ escrow, payload, sellerName }: { escrow: ApiEscrow; payload: string; sellerName: string }) {
  if (escrow.status === "funded" || escrow.status === "disputed") {
    return <HeldPanel escrow={escrow} payload={payload} sellerName={sellerName} />;
  }
  return <SettledPanel escrow={escrow} sellerName={sellerName} />;
}

function HeldPanel({ escrow, payload, sellerName }: { escrow: ApiEscrow; payload: string; sellerName: string }) {
  const disputed = escrow.status === "disputed";
  const amount = BigInt(escrow.amount);
  const qieSpent = BigInt(escrow.qieSpent);

  return (
    <section
      className={`space-y-6 p-5 sm:p-6 ${disputed ? "panel border-no-match/45" : "panel-strong"}`}
      aria-labelledby="held"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="held" className="display text-xl">
          {disputed ? "Payment frozen" : "Held until you confirm"}
        </h2>
        {disputed ? (
          <span className="chip chip-bad">Disputed</span>
        ) : (
          <span className="chip chip-ok">
            <ShieldCheck className="size-3.5" aria-hidden />
            Protected
          </span>
        )}
      </div>

      <EscrowTrack stage={disputed ? "frozen" : "held"} seller={sellerName} />

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-3">
        <Fact label="Held">
          <QieLogo name="qusdc" size={20} />
          <span className="num">{qusdcText(amount)} QUSDC</span>
        </Fact>
        <Fact label="Paid with">
          {qieSpent > 0n ? (
            <>
              <QieLogo name="qie" size={20} />
              <span className="num">{qieText(qieSpent)} QIE</span>
            </>
          ) : (
            <>
              <QieLogo name="qusdc" size={20} />
              QUSDC
            </>
          )}
        </Fact>
        <Fact label={disputed ? "Paid on" : "Protected until"}>
          <span className="num">{formatDate(disputed ? escrow.fundedAt : escrow.releaseAfter)}</span>
        </Fact>
      </dl>

      {disputed && <DisputeThread reason={escrow.reason} response={escrow.response} seller={sellerName} />}

      <WalletGate
        intro={
          <p className="text-ink-soft">
            Connect <span className="font-mono text-ink">{shortenAddress(escrow.buyer)}</span>, the wallet that paid.
          </p>
        }
      >
        {(address) =>
          isAddressEqual(address, escrow.buyer) ? (
            <HeldActions key={escrow.status} escrow={escrow} payload={payload} sellerName={sellerName} />
          ) : (
            <p className={ui.error}>
              This payment is from <span className="font-mono">{shortenAddress(escrow.buyer)}</span>. Switch accounts in
              your wallet.
            </p>
          )
        }
      </WalletGate>
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col-reverse gap-1">
      <dd className="flex min-w-0 items-center gap-2 font-semibold text-ink">{children}</dd>
      <dt className="label">{label}</dt>
    </div>
  );
}

function HeldActions({ escrow, payload, sellerName }: { escrow: ApiEscrow; payload: string; sellerName: string }) {
  const router = useRouter();
  const pp = useProtectedPay();
  const disputed = escrow.status === "disputed";
  const amount = `${qusdcText(BigInt(escrow.amount))} QUSDC`;
  const [busy, setBusy] = useState<"confirm" | "dispute" | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!pp) return <p className={ui.error}>Protected payments aren&apos;t set up on this deployment.</p>;

  async function act(kind: "confirm" | "dispute") {
    if (!pp) return;
    setBusy(kind);
    setError(null);
    try {
      if (kind === "confirm") {
        await pp.confirmDelivery(payload);
        setDone(`Released ${amount} to ${sellerName}.`);
      } else {
        await pp.openDispute(escrow.id, reason.trim());
        setDone("Payment frozen.");
      }
      router.refresh();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(null);
    }
  }

  if (done) {
    return (
      <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-ink-soft">
        <span className="chip chip-ok">Done</span>
        {done}
      </p>
    );
  }

  const confirmButton = (
    <button
      type="button"
      className={disputed ? ui.secondary : ui.primary}
      disabled={busy !== null}
      onClick={() => act("confirm")}
    >
      {busy === "confirm" && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      Confirm delivery
    </button>
  );

  return (
    <div className="space-y-5" aria-live="polite">
      {disputed ? (
        <>
          <p className="text-ink-soft">{sellerName} can refund you in full, or a reviewer splits it.</p>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
            {confirmButton}
            <p className="text-sm text-ink-soft">Sorted out? This releases it to {sellerName}.</p>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
            {confirmButton}
            <p className="text-sm font-medium text-ink">Free. You only sign.</p>
          </div>
          <p className="num text-sm text-ink-soft">
            Confirming releases {amount} to {sellerName}.{" "}
            {escrow.actions.dispute
              ? `Not received? Don't confirm. Report it by ${formatDate(escrow.releaseAfter)}.`
              : `The protection window has closed, so ${sellerName} can now claim it.`}
          </p>
          {escrow.actions.dispute &&
            (reporting ? (
              <div className="space-y-3 border-t border-line pt-5">
                <label htmlFor="escrow-reason" className={ui.label}>
                  What went wrong?
                </label>
                <textarea
                  id="escrow-reason"
                  className={`${ui.input} min-h-24`}
                  maxLength={MAX_REASON_LENGTH}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="It never arrived, or it isn't what I ordered."
                />
                <p className="num text-sm text-ink-soft">
                  It freezes the payment and shows on {sellerName}&apos;s record. {MAX_REASON_LENGTH - reason.length} left.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    className={ui.danger}
                    disabled={busy !== null || reason.trim().length === 0}
                    onClick={() => act("dispute")}
                  >
                    {busy === "dispute" && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                    Freeze the payment
                  </button>
                  <button type="button" className={ui.secondary} disabled={busy !== null} onClick={() => setReporting(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className={ui.secondary} onClick={() => setReporting(true)}>
                Report a problem
              </button>
            ))}
        </>
      )}
      {error && <p className={ui.error}>{error}</p>}
    </div>
  );
}

type Settled = { stage: EscrowStage; chip: string; chipClass: string; title: string; line: string | null };

/** How a closed escrow ended, in the buyer's words. A review can refund in full, pay in full or split. */
function settledView(escrow: ApiEscrow, sellerName: string): Settled {
  const amount = BigInt(escrow.amount);
  const back = BigInt(escrow.refunded);
  const date = formatDate(escrow.closedAt);
  const paid = { stage: "released", chip: "Released", chipClass: "chip chip-ok" } as const;
  const refunded = { stage: "refunded", chip: "Refunded", chipClass: "chip chip-ok" } as const;
  switch (escrow.status) {
    case "claimed":
      return {
        ...paid,
        title: `Paid to ${sellerName}`,
        line: `${qusdcText(amount)} QUSDC went to ${sellerName} on ${date}, after the protection window.`,
      };
    case "refunded":
      return { ...refunded, title: "Back in your wallet", line: `${qusdcText(back)} QUSDC came back to you on ${date}.` };
    case "resolved":
      if (back === amount) {
        return { ...refunded, title: "Refunded after review", line: `${qusdcText(back)} QUSDC came back to you on ${date}.` };
      }
      if (back === 0n) {
        return {
          ...paid,
          chip: "Settled",
          title: `Paid to ${sellerName} after review`,
          line: `${qusdcText(amount)} QUSDC went to ${sellerName} on ${date}.`,
        };
      }
      return { stage: "split", chip: "Settled", chipClass: "chip", title: "Split after review", line: null };
    default:
      return {
        ...paid,
        title: `Paid to ${sellerName}`,
        line: `${qusdcText(amount)} QUSDC went to ${sellerName} on ${date}, when you confirmed delivery.`,
      };
  }
}

function SettledPanel({ escrow, sellerName }: { escrow: ApiEscrow; sellerName: string }) {
  const settled = settledView(escrow, sellerName);
  const amount = BigInt(escrow.amount);
  const back = BigInt(escrow.refunded);

  return (
    <section className="panel space-y-5 p-5 sm:p-6" aria-labelledby="settled">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="settled" className="display min-w-0 text-lg break-words">
          {settled.title}
        </h2>
        <span className={settled.chipClass}>{settled.chip}</span>
      </div>
      <EscrowTrack stage={settled.stage} seller={sellerName} />
      {settled.line ? (
        <p className="num flex items-start gap-2.5 text-ink-soft">
          <QieLogo name="qusdc" size={20} className="mt-0.5" />
          <span className="min-w-0">{settled.line}</span>
        </p>
      ) : (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-3">
          <Fact label="Back to you">
            <QieLogo name="qusdc" size={20} />
            <span className="num">{qusdcText(back)} QUSDC</span>
          </Fact>
          <Fact label={`To ${sellerName}`}>
            <QieLogo name="qusdc" size={20} />
            <span className="num">{qusdcText(amount - back)} QUSDC</span>
          </Fact>
          <Fact label="Settled on">
            <span className="num">{formatDate(escrow.closedAt)}</span>
          </Fact>
        </dl>
      )}
      {escrow.resolution && (
        <figure className="rounded-[12px] border border-line bg-surface-2 px-4 py-3">
          <figcaption className="label">The reviewer wrote</figcaption>
          <blockquote className="mt-1 break-words text-ink">{escrow.resolution}</blockquote>
        </figure>
      )}
      {escrow.reason && <DisputeThread reason={escrow.reason} response={escrow.response} seller={sellerName} closed />}
    </section>
  );
}
