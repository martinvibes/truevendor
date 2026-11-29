"use client";

import type { VerdictStatus } from "@truevendor/core";
import { LoaderCircle } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import type { ApiVerdict } from "@/lib/api";

import { CharDiff } from "../CharDiff";
import { Stamp } from "../Stamp";
import { matchedAccount } from "./bank";
import { BlankStamp } from "./BlankStamp";
import { Masked } from "./Masked";
import type { PayeeState } from "./request";

/**
 * "Check the account they sent": the payee check under a Match. Its answer is a second, small
 * verdict row: the account is on the seller's QIE ID, or it isn't (with the look-alike boxed).
 */
export function PayeeCheck({
  state,
  qieName,
  onCheck,
}: {
  state: PayeeState;
  qieName: string;
  onCheck: (value: string) => void;
}) {
  const id = useId();
  const [value, setValue] = useState(state.kind === "idle" ? "" : state.value);
  const loading = state.kind === "loading";

  function submit(event: FormEvent) {
    event.preventDefault();
    if (value.trim()) onCheck(value.trim());
  }

  return (
    <div className="mt-5">
      <form onSubmit={submit} noValidate>
        <label htmlFor={id} className="label block">
          Check the account they sent
        </label>
        <div className="mt-1.5 flex items-center gap-2 rounded-[12px] border-[1.5px] border-line-strong bg-surface-2 py-1.5 pr-1.5 pl-3.5 transition-[border-color,box-shadow] focus-within:border-gold-3 focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--gold)_30%,transparent)]">
          <input
            id={id}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Bank account or wallet"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="go"
            maxLength={200}
            className="min-w-0 flex-1 bg-transparent font-mono text-[0.9rem] text-ink outline-none placeholder:font-sans placeholder:text-ink-mute focus-visible:outline-none"
          />
          <button type="submit" className="btn btn-ghost btn-sm" disabled={loading} aria-busy={loading}>
            {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
            Check
          </button>
        </div>
      </form>
      <div aria-live="polite">
        {state.kind === "done" && <PayeeRow key={state.verdict.checkedAt + state.value} verdict={state.verdict} qieName={qieName} />}
        {state.kind === "error" && (
          <Row status="failed" title={state.failure.title}>
            <p className="mt-0.5 text-sm text-ink-soft">{state.failure.detail}</p>
          </Row>
        )}
      </div>
    </div>
  );
}

function PayeeRow({ verdict, qieName }: { verdict: ApiVerdict; qieName: string }) {
  if (verdict.input.kind === "bankAccount") return <BankRow verdict={verdict} qieName={qieName} />;
  const lookalike = verdict.suggestions.find((s) => s.reason === "poisoning");
  switch (verdict.status) {
    case "match":
      return (
        <Row status="match" title={`It's on ${qieName}'s QIE ID`}>
          <p className="mt-0.5 font-mono text-[0.84rem] break-all text-ink-soft">{verdict.input.label}</p>
        </Row>
      );
    case "no_match":
      return lookalike && verdict.input.value ? (
        <Row status="no_match" title="A look-alike. Don't pay it.">
          <div className="mt-2">
            <CharDiff
              checked={verdict.input.value}
              genuine={lookalike.value}
              genuineLabel={`${qieName}'s address`}
              tone="no-match"
              long
            />
          </div>
        </Row>
      ) : (
        <Row status="no_match" title={verdict.headline}>
          <p className="mt-0.5 text-sm text-ink-soft">Pay only to the accounts above.</p>
        </Row>
      );
    case "invalid":
      return (
        <Row status="invalid" title="We couldn't read that account">
          <p className="mt-0.5 text-sm text-ink-soft">{verdict.detail}</p>
        </Row>
      );
    default:
      return (
        <Row status={verdict.status} title={verdict.headline}>
          <p className="mt-0.5 text-sm text-ink-soft">{verdict.detail}</p>
        </Row>
      );
  }
}

/**
 * A bank account they sent. Sellers publish these themselves, so a Match says "on their pass", not
 * "theirs". Only the last four digits are public, so there's no character diff to show.
 */
function BankRow({ verdict, qieName }: { verdict: ApiVerdict; qieName: string }) {
  switch (verdict.status) {
    case "match":
      return (
        <Row status="match" title={`It's on ${qieName}'s pass`}>
          <p className="mt-0.5 font-mono text-[0.84rem] text-ink-soft">
            <Masked text={matchedAccount(verdict)?.display ?? verdict.input.label} />
          </p>
          <p className="mt-1 text-sm text-ink-soft">Check the name your bank shows before you send.</p>
        </Row>
      );
    case "no_match":
      // Listed nowhere: say so plainly. Listed elsewhere (another seller, another bank): the API's words.
      return verdict.listedBy.length === 0 ? (
        <Row status="no_match" title={`Not on ${qieName}'s pass`}>
          <p className="mt-0.5 text-sm text-ink-soft">Don&apos;t pay until they verify it. {verdict.detail}</p>
        </Row>
      ) : (
        <Row status="no_match" title={verdict.headline}>
          <p className="mt-0.5 text-sm text-ink-soft">{verdict.detail}</p>
        </Row>
      );
    default:
      // Unavailable here (no server key) or unreadable: the API says which.
      return (
        <Row status={verdict.status} title={verdict.headline}>
          <p className="mt-0.5 text-sm text-ink-soft">{verdict.detail}</p>
        </Row>
      );
  }
}

type RowStatus = VerdictStatus | "failed";

const BORDER: Record<RowStatus, string> = {
  match: "border-[color-mix(in_srgb,var(--match)_45%,transparent)]",
  close_match: "border-[color-mix(in_srgb,var(--close)_45%,transparent)]",
  no_match: "border-[color-mix(in_srgb,var(--no-match)_50%,transparent)]",
  unverified: "border-line-strong",
  invalid: "border-line-strong",
  failed: "border-line-strong",
};

function Row({ status, title, children }: { status: RowStatus; title: string; children: React.ReactNode }) {
  return (
    // On phones the detail runs full width under the stamp and title, so a long address diff has room.
    <div
      className={`mt-3 grid grid-cols-[52px_minmax(0,1fr)] items-center gap-x-3.5 rounded-[12px] border bg-surface p-3 ${BORDER[status]}`}
    >
      <span className="flex sm:row-span-2 sm:self-start">
        {status === "invalid" || status === "failed" ? (
          <BlankStamp glyph={status === "failed" ? "failed" : "unreadable"} size={52} />
        ) : (
          <Stamp status={status} size={52} animate />
        )}
      </span>
      <p className="font-semibold leading-snug text-ink sm:self-end">{title}</p>
      <div className="col-span-2 min-w-0 max-sm:pt-1.5 sm:col-span-1 sm:col-start-2 sm:self-start">{children}</div>
    </div>
  );
}
