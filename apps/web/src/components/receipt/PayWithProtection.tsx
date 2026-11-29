"use client";

import { decodeReceiptOffer, shortenAddress, type ReceiptOffer } from "@truevendor/core";
import { Check, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { isAddressEqual, type Address } from "viem";
import { usePublicClient } from "wagmi";

import { QieLogo } from "@/components/QieLogo";
import { WalletGate } from "@/components/wallet/WalletGate";
import type { ApiQieQuote } from "@/lib/api";
import { ui } from "@/lib/ui";
import { describeError, useProtectedPay } from "@/lib/useSponsoredWrite";

import { EscrowTrack } from "./EscrowTrack";
import { qieText, qusdcText } from "./tokens";

type Method = "qusdc" | "qie";

/** The buyer pays a protected order into ProtectedPay: QUSDC first, or QIE swapped on QIEDEX. */
export function PayWithProtection({ payload, sellerName }: { payload: string; sellerName: string }) {
  const offer = useMemo(() => decodeReceiptOffer(payload), [payload]);
  const amount = offer.receipt.amount;
  const [method, setMethod] = useState<Method>("qusdc");
  const quote = useQieQuote(amount);
  const qieOk = quote.data?.payable === true;

  return (
    <section className="panel-strong space-y-6 p-5 sm:p-6" aria-labelledby="protect">
      <h2 id="protect" className="display text-xl">
        Pay with protection
      </h2>

      <EscrowTrack stage="unpaid" seller={sellerName} />

      <div>
        <p id="pay-in" className="label">
          Pay in
        </p>
        <div className="seg mt-2" role="group" aria-labelledby="pay-in">
          <button type="button" aria-pressed={method === "qusdc"} onClick={() => setMethod("qusdc")}>
            <QieLogo name="qusdc" size={20} />
            QUSDC
          </button>
          <button type="button" aria-pressed={method === "qie"} disabled={!qieOk} onClick={() => setMethod("qie")}>
            <QieLogo name="qie" size={20} />
            QIE
          </button>
        </div>
        <div className="mt-3 text-sm text-ink-soft" aria-live="polite">
          {method === "qusdc" ? (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="num font-semibold text-ink">{qusdcText(amount)} QUSDC</span>
              <span>held as is, nothing swapped.</span>
            </p>
          ) : quote.data?.payable ? (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <QieLogo name="qiedex" size={18} />
              <span className="num font-semibold text-ink">≈ {qieText(BigInt(quote.data.qieIn))} QIE</span>
              <span>swapped on QIEDEX. Unused QIE comes back.</span>
            </p>
          ) : null}
          {quote.data && !quote.data.payable && <p className="mt-1.5 text-ink-mute">{qieProblem(quote.data)}</p>}
        </div>
      </div>

      <WalletGate
        intro={
          <p className="text-ink-soft">
            Connect <span className="font-mono text-ink">{shortenAddress(offer.receipt.buyer)}</span>, the wallet this
            order is for.
          </p>
        }
      >
        {(address) =>
          isAddressEqual(address, offer.receipt.buyer) ? (
            <PayAction offer={offer} method={method} quote={quote.data} address={address} />
          ) : (
            <p className={ui.error}>
              This order is for <span className="font-mono">{shortenAddress(offer.receipt.buyer)}</span>. Switch accounts
              in your wallet.
            </p>
          )
        }
      </WalletGate>
    </section>
  );
}

function qieProblem(quote: ApiQieQuote): string {
  if (!quote.priceFresh) return "Paying in QIE is paused while the price feed catches up.";
  if (quote.qieIn === "0") return "QIEDEX can't fill this amount right now.";
  return "QIEDEX is above the fair QIE price right now.";
}

function useQieQuote(amount: bigint) {
  const [data, setData] = useState<ApiQieQuote | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/escrow/quote?amount=${amount}`)
      .then((r) => (r.ok ? (r.json() as Promise<ApiQieQuote>) : null))
      .then((q) => live && setData(q))
      .catch(() => live && setData(null));
    return () => {
      live = false;
    };
  }, [amount]);
  return { data };
}

interface Step {
  label: string;
  hint: string;
}

/** One button; approval and payment run as numbered steps underneath it. */
function PayAction({
  offer,
  method,
  quote,
  address,
}: {
  offer: ReceiptOffer;
  method: Method;
  quote: ApiQieQuote | null;
  address: Address;
}) {
  const router = useRouter();
  const pp = useProtectedPay();
  const publicClient = usePublicClient();
  const amount = offer.receipt.amount;
  const [funds, setFunds] = useState<{ qusdc: bigint; allowance: bigint; qie: bigint } | null>(null);
  const [run, setRun] = useState<{ steps: Step[]; at: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadFunds = useCallback(async () => {
    if (!pp || !publicClient) return;
    try {
      const [{ balance, allowance }, qie] = await Promise.all([pp.qusdcStatus(), publicClient.getBalance({ address })]);
      setFunds({ qusdc: balance, allowance, qie });
    } catch {
      setFunds(null);
    }
  }, [pp, publicClient, address]);

  useEffect(() => {
    void loadFunds();
  }, [loadFunds]);

  if (!pp) return <p className={ui.error}>Protected payments aren&apos;t set up on this deployment.</p>;

  const needsApproval = funds ? funds.allowance < amount : true;
  const qieValue = quote?.payable ? BigInt(quote.suggestedValue) : 0n;
  const short =
    funds && method === "qusdc" && funds.qusdc < amount
      ? `This wallet holds ${qusdcText(funds.qusdc)} QUSDC.${quote?.payable ? " Pay in QIE instead." : ""}`
      : funds && method === "qie" && quote?.payable && funds.qie < qieValue
        ? `This wallet holds ${qieText(funds.qie)} QIE.`
        : null;

  async function pay() {
    if (!pp) return;
    setBusy(true);
    setError(null);
    try {
      if (method === "qusdc") {
        const steps: Step[] = [
          ...(needsApproval
            ? [{ label: `Allow ${qusdcText(amount)} QUSDC`, hint: "Approve in your wallet. It costs a little QIE." }]
            : []),
          { label: "Pay into escrow", hint: "Sign in your wallet. TrueVendor pays the gas." },
        ];
        setRun({ steps, at: 0 });
        if (needsApproval) {
          await pp.approveQusdc(amount);
          setRun({ steps, at: 1 });
        }
        await pp.payWithQusdc(offer);
        setRun({ steps, at: steps.length });
      } else {
        const steps: Step[] = [{ label: "Pay into escrow", hint: "Confirm in your wallet. QIEDEX swaps it to QUSDC." }];
        setRun({ steps, at: 0 });
        await pp.payWithQie(offer);
        setRun({ steps, at: 1 });
      }
      router.refresh();
    } catch (e) {
      setError(describeError(e));
      setRun(null);
      void loadFunds();
    } finally {
      setBusy(false);
    }
  }

  const label =
    method === "qusdc"
      ? `Pay ${qusdcText(amount)} QUSDC with protection`
      : `Pay ${quote?.payable ? qieText(BigInt(quote.qieIn)) : "…"} QIE with protection`;
  const note =
    method === "qie" ? "One prompt. Gas is in QIE." : needsApproval ? "Two prompts: allow, then sign." : "Free. You only sign.";
  const paid = run !== null && run.at >= run.steps.length;

  return (
    <div className="space-y-5" aria-live="polite">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
        <button
          type="button"
          className={ui.primary}
          disabled={busy || paid || !funds || short !== null || (method === "qie" && !quote?.payable)}
          onClick={pay}
        >
          {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {label}
        </button>
        <p className="text-sm font-medium text-ink">{note}</p>
      </div>

      {run && (
        <ol className="space-y-3" aria-label="Progress">
          {run.steps.map((step, i) => {
            const state = i < run.at ? "done" : i === run.at ? "active" : "todo";
            return (
              <li key={step.label} className="flex items-start gap-3">
                <span
                  aria-hidden
                  className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border text-[0.75rem] font-bold ${
                    state === "done"
                      ? "border-tick bg-tick text-bg"
                      : state === "active"
                        ? "border-gold-3 text-gold-3"
                        : "border-line-strong text-ink-mute"
                  }`}
                >
                  {state === "done" ? (
                    <Check className="size-3.5" strokeWidth={3} />
                  ) : state === "active" ? (
                    <LoaderCircle className="size-3.5 animate-spin" />
                  ) : (
                    i + 1
                  )}
                </span>
                <div className="min-w-0">
                  <p className={`font-semibold ${state === "todo" ? "text-ink-mute" : "text-ink"}`}>
                    {step.label}
                    <span className="sr-only"> ({state === "done" ? "done" : state === "active" ? "in progress" : "next"})</span>
                  </p>
                  {state === "active" && <p className="text-sm text-ink-soft">{step.hint}</p>}
                </div>
              </li>
            );
          })}
          {paid && (
            <li className="flex items-center gap-3 pl-9 text-sm text-ink-soft">
              <span className="chip chip-ok">Held</span>
              Loading your receipt…
            </li>
          )}
        </ol>
      )}

      {funds && !run && (
        <p className="num text-sm text-ink-mute">
          In this wallet: {qusdcText(funds.qusdc)} QUSDC · {qieText(funds.qie)} QIE
        </p>
      )}
      {short && <p className="note text-ink">{short}</p>}
      {error && <p className={ui.error}>{error}</p>}
    </div>
  );
}
