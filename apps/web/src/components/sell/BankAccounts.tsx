"use client";

import { bankName, formatDate, NIGERIAN_BANKS, type BankId, type PayeeAccountView } from "@truevendor/core";
import { Landmark, LoaderCircle } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import type { Hex } from "viem";

import { ui } from "@/lib/ui";
import { describeError, usePayeeAccounts } from "@/lib/useSponsoredWrite";

import { SelectChevron } from "./PageHandle";
import { useSeller } from "./SellerContext";

const BANKS = (Object.keys(NIGERIAN_BANKS) as BankId[]).sort((a, b) => bankName(a).localeCompare(bankName(b)));

const ROW = "grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-3.5 px-4 py-3.5 sm:gap-x-4 sm:px-5";
const CONFIRM =
  "mx-4 mb-3.5 flex flex-wrap items-center gap-3 rounded-[12px] border border-line bg-surface-2 px-4 py-3 sm:mx-5";
const MARK_BOX = "grid size-11 place-items-center rounded-[12px] border border-line bg-surface-2 text-ink-soft";

/**
 * The bank accounts a seller takes payment into, published on their profile so buyers can check
 * one before paying. The number goes to TrueVendor once for its private subject; only the bank
 * and last four digits are ever shown or stored.
 */
export function BankAccounts() {
  const { profile, refresh } = useSeller();
  const payee = usePayeeAccounts();
  const accounts = profile.payeeAccounts ?? [];
  const [busy, setBusy] = useState<Hex | null>(null);
  const [confirming, setConfirming] = useState<Hex | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(subject: Hex) {
    if (!payee) return;
    setBusy(subject);
    setError(null);
    try {
      await payee.remove(subject);
      setConfirming(null);
      refresh();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="bank-title" className="space-y-3 pt-4">
      <div className="space-y-1">
        <h2 id="bank-title" className="display text-lg">
          Bank accounts
        </h2>
        <p className="text-sm text-ink-mute">
          Buyers can check this account before paying. Only the last 4 digits are shown.
        </p>
      </div>

      {accounts.length > 0 && (
        <ul className="panel divide-y divide-line">
          {accounts.map((account) => (
            <AccountRow
              key={account.subject}
              account={account}
              busy={busy !== null}
              removing={busy === account.subject}
              confirming={confirming === account.subject}
              canRemove={payee !== null}
              onAskRemove={() => setConfirming(account.subject)}
              onCancelRemove={() => setConfirming(null)}
              onRemove={() => remove(account.subject)}
            />
          ))}
        </ul>
      )}

      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}

      {payee && <AddBankAccount add={payee.add} onAdded={refresh} />}
    </section>
  );
}

function AccountRow({
  account,
  busy,
  removing,
  confirming,
  canRemove,
  onAskRemove,
  onCancelRemove,
  onRemove,
}: {
  account: PayeeAccountView;
  busy: boolean;
  removing: boolean;
  confirming: boolean;
  canRemove: boolean;
  onAskRemove: () => void;
  onCancelRemove: () => void;
  onRemove: () => void;
}) {
  return (
    <li>
      <div className={ROW}>
        <span className={MARK_BOX}>
          <Landmark className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          {account.last4 ? (
            <p className="flex flex-wrap items-baseline gap-x-2 font-semibold">
              {account.bank ? bankName(account.bank) : "Bank account"}
              <span className="num">····{account.last4}</span>
            </p>
          ) : (
            <p className="font-semibold">{account.display}</p>
          )}
          {account.addedAt > 0 && <p className="text-sm text-ink-mute">Added {formatDate(account.addedAt)}</p>}
        </div>
        {canRemove && !confirming && (
          <button type="button" className={`${ui.secondarySm} text-ink-soft`} disabled={busy} onClick={onAskRemove}>
            Remove
          </button>
        )}
      </div>
      {confirming && (
        <div
          role="group"
          aria-label="Confirm removal"
          className={CONFIRM}
        >
          <p className="min-w-0 flex-1 basis-48 text-sm font-medium">
            Buyers checking this account won&apos;t find it on your pass.
          </p>
          <div className="flex gap-2">
            <button type="button" className={`${ui.danger} btn-sm`} disabled={busy} onClick={onRemove}>
              {removing && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              {removing ? "Removing" : "Remove account"}
            </button>
            <button type="button" className={ui.secondarySm} disabled={removing} onClick={onCancelRemove}>
              Keep
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function AddBankAccount({
  add,
  onAdded,
}: {
  add: (account: string, bank?: string) => Promise<{ display: string }>;
  onAdded: () => void;
}) {
  const id = useId();
  const [bank, setBank] = useState<BankId | "">("");
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const ready = bank !== "" && number.length === 10;

  // POSTed in the body, never put in a URL, and cleared once the account is published.
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    setAdded(null);
    try {
      const result = await add(number, bank);
      setNumber("");
      setAdded(result.display);
      onAdded();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="panel p-4 sm:p-6" autoComplete="off">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <label htmlFor={`${id}-bank`} className={ui.label}>
            Bank
          </label>
          <div className="relative mt-2">
            <select
              id={`${id}-bank`}
              value={bank}
              onChange={(e) => setBank(e.target.value as BankId | "")}
              className={`${ui.select} pr-10`}
              required
            >
              <option value="" disabled>
                Choose your bank
              </option>
              {BANKS.map((b) => (
                <option key={b} value={b}>
                  {bankName(b)}
                </option>
              ))}
            </select>
            <SelectChevron />
          </div>
        </div>
        <div>
          <label htmlFor={`${id}-number`} className={ui.label}>
            Account number
          </label>
          <input
            id={`${id}-number`}
            value={number}
            onChange={(e) => setNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            placeholder="10 digits"
            aria-describedby={`${id}-number-hint`}
            className={`${ui.inputMono} mt-2`}
          />
          <p id={`${id}-number-hint`} className="sr-only">
            The 10-digit NUBAN. Only the last 4 digits are published.
          </p>
        </div>
      </div>
      <div className="mt-5 space-y-2">
        <button type="submit" className={ui.primary} disabled={!ready || busy}>
          {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {busy ? "Adding" : "Add bank account"}
        </button>
        <p className={ui.hint}>Free. You only sign.</p>
      </div>
      <div aria-live="polite" className="[&:not(:empty)]:mt-5">
        {error && <p className={ui.error}>{error}</p>}
        {added && !error && <p className={ui.success}>Added {added}. Buyers can check it now.</p>}
      </div>
    </form>
  );
}
