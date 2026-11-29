"use client";

import { Link2, LoaderCircle, Phone, WalletMinimal, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import type { ApiVerdict } from "@/lib/api";

import { BrandIcon } from "./BrandIcon";
import { headlineOf } from "./check/bank";
import { checkUrl, detectedMode, explicitQuery, fromShared, MODE_INFO, MODES, segApplies, type Mode } from "./check/query";
import { postCheck, type CheckFailure, type PayeeState } from "./check/request";
import { FailureView, PendingView, VerdictView } from "./VerdictView";

export interface Example {
  label: string;
  q: string;
  payee?: string;
  /** How the example's bare handle is read. Instagram when absent. */
  mode?: Mode;
}

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "done"; query: string; verdict: ApiVerdict }
  | { kind: "error"; failure: CheckFailure; retry: { text: string; mode: Mode; payee: string } };

const FIELD_ICON: Record<Mode, LucideIcon> = { instagram: Link2, tiktok: Link2, whatsapp: Phone, account: WalletMinimal };

function ModeIcon({ mode }: { mode: Mode }) {
  if (mode === "account") return <WalletMinimal className="size-4" aria-hidden />;
  return <BrandIcon name={mode} size={16} />;
}

const SPOKEN_STATUS: Record<ApiVerdict["status"], string> = {
  match: "Match",
  close_match: "Close match",
  no_match: "No match",
  unverified: "Not verified",
  invalid: "Couldn't read it",
};

/** A short summary for screen readers, instead of reading the whole card aloud. */
function announce(state: State): string {
  switch (state.kind) {
    case "idle":
      return "";
    case "loading":
      return "Checking on QIE Mainnet.";
    case "done":
      return `${SPOKEN_STATUS[state.verdict.status]}. ${headlineOf(state.verdict)}`;
    case "error":
      return state.failure.title;
  }
}

/** Keeps the URL shareable without ever putting a phone number in it. */
function syncUrl(q: string, payee: string) {
  window.history.replaceState(null, "", checkUrl(q, payee));
}

/** Brings the result into view on small screens, where it opens below the fold. */
function reveal(element: HTMLElement | null) {
  if (!element || element.getBoundingClientRect().top < window.innerHeight * 0.6) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
}

/**
 * The counter: one field, a seg that says how to read a bare handle, and the verdict opening in
 * place under it. A payee can be checked along with the query (`?payee=`, the look-alike example)
 * or afterwards from the Match card.
 */
export function Checker({
  initialQuery = "",
  initialPayee = "",
  examples,
}: {
  initialQuery?: string;
  initialPayee?: string;
  examples: Example[];
}) {
  const [initial] = useState(() => fromShared(initialQuery));
  const [mode, setMode] = useState<Mode>(initial.mode);
  const [text, setText] = useState(initial.text);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [payee, setPayee] = useState<PayeeState>({ kind: "idle" });
  const abort = useRef<AbortController | null>(null);
  const payeeAbort = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const run = useCallback(async (value: string, as: Mode, payeeValue: string) => {
    const q = explicitQuery(value, as);
    if (!q) {
      inputRef.current?.focus();
      return;
    }
    abort.current?.abort();
    payeeAbort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setState({ kind: "loading" });
    setPayee(payeeValue ? { kind: "loading", value: payeeValue } : { kind: "idle" });
    syncUrl(q, payeeValue);

    try {
      const [seller, account] = await Promise.all([
        postCheck(q, undefined, controller.signal),
        payeeValue ? postCheck(q, payeeValue, controller.signal) : null,
      ]);
      if (!seller.ok) {
        setState({ kind: "error", failure: seller.failure, retry: { text: value, mode: as, payee: payeeValue } });
        setPayee({ kind: "idle" });
      } else {
        setState({ kind: "done", query: q, verdict: seller.verdict });
        if (account) {
          setPayee(
            account.ok
              ? { kind: "done", value: payeeValue, verdict: account.verdict }
              : { kind: "error", value: payeeValue, failure: account.failure },
          );
        }
      }
      requestAnimationFrame(() => reveal(resultRef.current));
    } catch (error) {
      if ((error as Error).name !== "AbortError") throw error;
    }
  }, []);

  const checkPayee = useCallback(
    async (value: string) => {
      if (state.kind !== "done") return;
      payeeAbort.current?.abort();
      const controller = new AbortController();
      payeeAbort.current = controller;
      setPayee({ kind: "loading", value });
      syncUrl(state.query, value);
      try {
        const result = await postCheck(state.query, value, controller.signal);
        setPayee(
          result.ok
            ? { kind: "done", value, verdict: result.verdict }
            : { kind: "error", value, failure: result.failure },
        );
      } catch (error) {
        if ((error as Error).name !== "AbortError") throw error;
      }
    },
    [state],
  );

  useEffect(() => {
    if (initial.text) void run(initial.text, initial.mode, initialPayee);
    // Only on first load: later checks are explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void run(text, mode, "");
  }

  function onType(value: string) {
    setText(value);
    const detected = detectedMode(value, mode);
    if (detected) setMode(detected);
  }

  function pick(next: Mode) {
    setMode(next);
    inputRef.current?.focus();
    // The field holds something the seg can't describe (a .qie name): ready it to be typed over.
    if (!segApplies(text)) inputRef.current?.select();
    // A shown result for a bare handle is re-read on the new platform straight away.
    if (state.kind === "done" && explicitQuery(text, next) !== state.query) void run(text, next, "");
  }

  function tryExample(example: Example) {
    const as = example.mode ?? "instagram";
    setMode(as);
    setText(example.q);
    void run(example.q, as, example.payee ?? "");
  }

  const info = MODE_INFO[mode];
  const FieldIcon = FIELD_ICON[mode];
  const pressed = segApplies(text) ? mode : null;
  const loading = state.kind === "loading";

  return (
    <div>
      <form onSubmit={onSubmit} role="search" aria-label="Check a seller" noValidate>
        <label htmlFor="q" className="sr-only">
          What the seller sent
        </label>
        <div className="search">
          <FieldIcon className="size-5 shrink-0 text-ink-mute max-[359px]:hidden" aria-hidden />
          <input
            ref={inputRef}
            id="q"
            name="q"
            value={text}
            onChange={(e) => onType(e.target.value)}
            placeholder={info.placeholder}
            inputMode={info.inputMode}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            maxLength={200}
          />
          <button type="submit" className="btn btn-primary" aria-busy={loading}>
            {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
            Check
          </button>
        </div>

        <div
          role="group"
          aria-label="Read it as"
          className="seg mt-[18px] grid w-full grid-cols-4 sm:inline-flex sm:w-auto"
        >
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={pressed === m}
              onClick={() => pick(m)}
              className="max-sm:h-[50px] max-sm:flex-col max-sm:justify-center max-sm:gap-1 max-sm:px-1 max-sm:text-[0.74rem]"
            >
              <ModeIcon mode={m} />
              {MODE_INFO[m].label}
            </button>
          ))}
        </div>
        {pressed && info.hint && <p className="mt-2.5 text-[0.82rem] text-ink-mute">{info.hint}</p>}
      </form>

      <p className="sr-only" aria-live="polite" role="status">
        {announce(state)}
      </p>
      <div ref={resultRef} className="scroll-mt-24" aria-busy={loading}>
        {state.kind !== "idle" && (
          <div className="mt-8 sm:mt-10">
            {state.kind === "loading" && <PendingView />}
            {state.kind === "done" && (
              <VerdictView
                key={state.verdict.checkedAt + state.query}
                verdict={state.verdict}
                query={state.query}
                payee={payee}
                onCheckPayee={checkPayee}
              />
            )}
            {state.kind === "error" && (
              <FailureView
                failure={state.failure}
                onRetry={() => void run(state.retry.text, state.retry.mode, state.retry.payee)}
              />
            )}
          </div>
        )}
      </div>

      {examples.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-2 text-[0.82rem]">
          <span className="mr-1 text-ink-mute">Try</span>
          {examples.map((example) => (
            <button
              key={example.label}
              type="button"
              onClick={() => tryExample(example)}
              className={`cursor-pointer rounded-full border border-line px-2.5 py-1 text-ink-soft transition-colors hover:border-line-strong hover:text-ink ${
                example.label.includes(" ") ? "" : "font-mono text-[0.78rem]"
              }`}
            >
              {example.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
