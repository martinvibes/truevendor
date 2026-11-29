"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDate, protectedPayAbi, shortenAddress, type EscrowView } from "@truevendor/core";
import { CheckCheck, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { parseUnits, type Address } from "viem";
import { usePublicClient, useWriteContract } from "wagmi";

import { DisputeThread } from "@/components/DisputeThread";
import { QieLogo } from "@/components/QieLogo";
import { qusdcText } from "@/components/receipt/tokens";
import { profilePath } from "@/lib/api";
import { ui } from "@/lib/ui";
import { useReader } from "@/lib/useReader";
import { ActionError, describeError, useProtectedPay } from "@/lib/useSponsoredWrite";

/** The contract's page limit: the newest 200 escrows are scanned for open disputes. */
const SCAN = 200n;
const MAX_NOTE_LENGTH = 280;

type Seller = { name: string; qieName: string | null };

/** Disputed ProtectedPay payments, split by an attester from their own wallet (never sponsored). */
export function EscrowDisputes() {
  const pp = useProtectedPay();
  const { reader } = useReader();
  const publicClient = usePublicClient();
  const queryClient = useQueryClient();
  const [done, setDone] = useState<string | null>(null);

  const escrows = useQuery({
    queryKey: ["attest-escrows"],
    enabled: pp?.reader != null && reader !== null && publicClient !== undefined,
    queryFn: async () => {
      const contract = { address: pp!.address, abi: protectedPayAbi } as const;
      const count = await publicClient!.readContract({
        ...contract,
        functionName: "escrowCount",
      });
      const ids = await publicClient!.readContract({
        ...contract,
        functionName: "escrowIdsPage",
        args: [count > SCAN ? count - SCAN : 0n, SCAN],
      });
      const all = (await Promise.all(ids.map((id) => pp!.reader!.loadEscrow(id))))
        .filter((e): e is EscrowView => e !== null)
        .reverse();
      const disputed = all.filter((e) => e.status === "disputed");
      const settled = all.filter((e) => e.status === "resolved").slice(0, 5);

      const vendors = [...new Set([...disputed, ...settled].map((e) => e.vendor.toLowerCase()))] as Address[];
      const profiles = await Promise.all(vendors.map((v) => reader!.loadVendor(v)));
      const sellers = new Map<string, Seller>();
      vendors.forEach((v, i) => {
        const qieName = profiles[i]?.qieName || null;
        sellers.set(v, { name: qieName ?? shortenAddress(v), qieName });
      });
      return { disputed, settled, sellers };
    },
  });

  const onSettled = useCallback(
    (message: string) => {
      setDone(message);
      void queryClient.invalidateQueries({ queryKey: ["attest-escrows"] });
    },
    [queryClient],
  );

  if (!pp) return null;

  const sellerOf = (e: EscrowView): Seller =>
    escrows.data?.sellers.get(e.vendor.toLowerCase()) ?? {
      name: shortenAddress(e.vendor),
      qieName: null,
    };
  const disputed = escrows.data?.disputed ?? [];
  const settled = escrows.data?.settled ?? [];

  return (
    <section className="space-y-4" aria-labelledby="frozen">
      <div className="flex items-center gap-3">
        <h2 id="frozen" className="display text-xl">
          Frozen payments
        </h2>
        {disputed.length > 0 && <span className="chip chip-bad num">{disputed.length}</span>}
      </div>

      <div aria-live="polite">{done && <p className={ui.success}>{done}</p>}</div>

      {escrows.isPending ? (
        <span className="skeleton block h-72 w-full rounded-panel" aria-label="Loading payments" />
      ) : escrows.isError ? (
        <p className={ui.error}>Couldn&apos;t read ProtectedPay. Reload to try again.</p>
      ) : disputed.length === 0 ? (
        <div className="panel flex items-center gap-3 px-5 py-6 text-ink-soft">
          <CheckCheck className="size-5 text-tick" aria-hidden />
          Nothing frozen. Disputed payments show here.
        </div>
      ) : (
        disputed.map((escrow) => (
          <DisputeCard key={escrow.id} escrow={escrow} seller={sellerOf(escrow)} onSettled={onSettled} />
        ))
      )}

      {settled.length > 0 && (
        <div className="space-y-2.5 pt-2">
          <h3 id="settled-payments" className="font-sans text-sm font-semibold tracking-normal text-ink-soft">
            Recently settled
          </h3>
          <div className="panel overflow-hidden px-1 sm:px-2">
            <table className="table" aria-labelledby="settled-payments">
              <thead>
                <tr>
                  <th scope="col">Payment</th>
                  <th scope="col">Split</th>
                  <th scope="col" className="hidden sm:table-cell">
                    Settled
                  </th>
                </tr>
              </thead>
              <tbody>
                {settled.map((e) => {
                  const seller = sellerOf(e).name;
                  return (
                    <tr key={e.id}>
                      <td className="align-top">
                        <span className="num block font-semibold text-ink">{qusdcText(e.amount)} QUSDC</span>
                        <span className="block text-[0.8rem] break-all text-ink-mute">{seller}</span>
                      </td>
                      <td className="num align-top text-ink-soft">
                        <span className="block">{qusdcText(e.refunded)} to the buyer</span>
                        <span className="block break-all">
                          {qusdcText(e.amount - e.refunded)} to {seller}
                        </span>
                        <span className="mt-1 block text-[0.78rem] text-ink-mute sm:hidden">
                          {formatDate(e.closedAt)}
                        </span>
                      </td>
                      <td className="num hidden align-top text-ink-soft sm:table-cell">{formatDate(e.closedAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

type Preset = "buyer" | "seller" | "half" | "custom";

const PRESETS: { id: Preset; label: string }[] = [
  { id: "buyer", label: "Refund buyer" },
  { id: "seller", label: "Pay seller" },
  { id: "half", label: "Split 50/50" },
  { id: "custom", label: "Custom" },
];

/** The buyer's share typed in QUSDC, or null when it isn't a valid amount up to the total. */
function parseShare(text: string, total: bigint): bigint | null {
  const value = text.trim();
  if (!/^\d{1,9}(\.\d{0,6})?$/.test(value)) return null;
  const units = parseUnits(value, 6);
  return units <= total ? units : null;
}

function DisputeCard({
  escrow,
  seller,
  onSettled,
}: {
  escrow: EscrowView;
  seller: Seller;
  onSettled: (message: string) => void;
}) {
  const pp = useProtectedPay();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const amount = escrow.amount;
  const [preset, setPreset] = useState<Preset | null>(null);
  const [custom, setCustom] = useState("");
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);

  const toBuyer =
    preset === "buyer"
      ? amount
      : preset === "seller"
        ? 0n
        : preset === "half"
          ? amount / 2n
          : preset === "custom"
            ? parseShare(custom, amount)
            : null;
  const toSeller = toBuyer === null ? null : amount - toBuyer;
  const buyerPct = toBuyer === null || amount === 0n ? 0 : Number((toBuyer * 10_000n) / amount) / 100;
  const ready = toBuyer !== null && note.trim().length > 0;
  const id = escrow.id.slice(2, 10);

  async function settle() {
    if (!pp || !publicClient || toBuyer === null || toSeller === null) return;
    setBusy(true);
    setError(null);
    try {
      const hash = await writeContractAsync({
        address: pp.address,
        abi: protectedPayAbi,
        functionName: "resolveDispute",
        args: [escrow.id, toBuyer, note.trim()],
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new ActionError("The transaction failed on-chain.");
      onSettled(`Settled. ${qusdcText(toBuyer)} QUSDC to the buyer, ${qusdcText(toSeller)} QUSDC to ${seller.name}.`);
    } catch (e) {
      setError(describeError(e));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="panel overflow-hidden" aria-labelledby={`escrow-${id}`}>
      <header className="flex items-start justify-between gap-3 px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <h3 id={`escrow-${id}`} className="flex items-center gap-2.5 font-sans tracking-normal">
            <QieLogo name="qusdc" size={24} />
            <span className="display num text-2xl leading-none">{qusdcText(amount)}</span>
            <span className="text-sm font-semibold text-ink-soft">QUSDC</span>
          </h3>
          <p className="num mt-2 text-sm text-ink-soft">
            To{" "}
            {seller.qieName ? (
              <Link href={profilePath(seller.qieName)} className={ui.link}>
                {seller.qieName}
              </Link>
            ) : (
              <span className="font-mono break-all text-ink">{seller.name}</span>
            )}{" "}
            · from <span className="font-mono text-ink">{shortenAddress(escrow.buyer)}</span> · paid{" "}
            {formatDate(escrow.fundedAt)}
          </p>
        </div>
        <span className="chip chip-bad">Frozen</span>
      </header>

      <div className="border-t border-line px-4 py-5 sm:px-5">
        <DisputeThread reason={escrow.reason} response={escrow.response} seller={seller.name} />
      </div>

      <div className="space-y-5 border-t border-line bg-surface-2 px-4 py-5 sm:px-5">
        <div>
          <p id={`split-${id}`} className={ui.label}>
            Split it
          </p>
          <div
            className="seg mt-2 grid grid-cols-2 sm:inline-flex [&>button]:justify-center"
            role="group"
            aria-labelledby={`split-${id}`}
          >
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={preset === p.id}
                disabled={busy}
                onClick={() => {
                  setPreset(p.id);
                  setConfirming(false);
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {preset === "custom" && (
          <div>
            <label htmlFor={`custom-${id}`} className={ui.label}>
              Back to the buyer
            </label>
            <div className="mt-1.5 flex items-center gap-3">
              <input
                id={`custom-${id}`}
                value={custom}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                disabled={busy}
                onChange={(e) => {
                  setCustom(e.target.value);
                  setConfirming(false);
                }}
                aria-invalid={custom !== "" && toBuyer === null}
                aria-describedby={`custom-hint-${id}`}
                className={`${ui.input} num max-w-40`}
              />
              <span id={`custom-hint-${id}`} className="num text-sm text-ink-soft">
                of {qusdcText(amount)} QUSDC
              </span>
            </div>
            {custom !== "" && toBuyer === null && (
              <p className="mt-1.5 text-sm text-no-match">Enter 0 to {qusdcText(amount)}.</p>
            )}
          </div>
        )}

        <div aria-live="polite">
          {toBuyer !== null && toSeller !== null && (
            <div>
              <div aria-hidden className="flex h-1.5 overflow-hidden rounded-full bg-tick">
                <i className="block bg-gold" style={{ width: `${buyerPct}%` }} />
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-4 text-sm">
                <div className="flex min-w-0 flex-col-reverse gap-1">
                  <dd className="num font-semibold text-ink">{qusdcText(toBuyer)} QUSDC</dd>
                  <dt className="label flex items-center gap-1.5">
                    <i aria-hidden className="size-2 rounded-full bg-gold" />
                    To the buyer
                  </dt>
                </div>
                <div className="flex min-w-0 flex-col-reverse gap-1 text-right">
                  <dd className="num font-semibold text-ink">{qusdcText(toSeller)} QUSDC</dd>
                  <dt className="label flex min-w-0 items-center justify-end gap-1.5">
                    <i aria-hidden className="size-2 shrink-0 rounded-full bg-tick" />
                    <span className="truncate">To {seller.name}</span>
                  </dt>
                </div>
              </dl>
            </div>
          )}
        </div>

        <div>
          <label htmlFor={`note-${id}`} className={ui.label}>
            Note to both
          </label>
          <textarea
            id={`note-${id}`}
            value={note}
            rows={2}
            maxLength={MAX_NOTE_LENGTH}
            disabled={busy}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What you found, and why this split."
            className={`${ui.input} mt-1.5`}
          />
          <p className="num mt-1.5 text-sm text-ink-soft">
            Shown on the buyer&apos;s receipt. {MAX_NOTE_LENGTH - note.length} left.
          </p>
        </div>

        {confirming && toBuyer !== null && toSeller !== null ? (
          <div className="note space-y-3" role="group" aria-label="Confirm the split">
            <p className="num font-semibold text-ink">
              Send {qusdcText(toBuyer)} QUSDC to the buyer and {qusdcText(toSeller)} QUSDC to {seller.name}?
            </p>
            <p className="text-sm text-ink-soft">It can&apos;t be undone. Your wallet pays the gas.</p>
            <div className="flex flex-wrap items-center gap-3">
              <button ref={confirmRef} type="button" className={ui.primary} disabled={busy} onClick={settle}>
                {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                Yes, settle it
              </button>
              <button type="button" className={ui.secondary} disabled={busy} onClick={() => setConfirming(false)}>
                Back
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className={ui.primary} disabled={!ready} onClick={() => setConfirming(true)}>
            Settle payment
          </button>
        )}

        {error && <p className={ui.error}>{error}</p>}
      </div>
    </article>
  );
}
