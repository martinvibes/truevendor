"use client";

import { LoaderCircle, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import type { ApiError, ApiVerdict } from "@/lib/api";

import { VerdictView } from "./VerdictView";

export interface Example {
  label: string;
  q: string;
  payee?: string;
}

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "done"; verdict: ApiVerdict }
  | { kind: "error"; message: string };

export function Checker({
  initialQuery = "",
  initialPayee = "",
  examples,
}: {
  initialQuery?: string;
  initialPayee?: string;
  examples: Example[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [payee, setPayee] = useState(initialPayee);
  const [withPayee, setWithPayee] = useState(initialPayee.length > 0);
  const [state, setState] = useState<State>({ kind: "idle" });
  const abort = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const run = useCallback(
    async (q: string, p: string) => {
      if (!q.trim()) return;
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      setState({ kind: "loading" });

      // Phone numbers stay out of the URL (and out of server logs and browser history).
      const params = new URLSearchParams({ q });
      if (p) params.set("payee", p);
      const shareable = !/\d{7,}/.test(q + p);
      router.replace(shareable ? `/?${params}` : "/", { scroll: false });

      try {
        const response = await fetch("/api/v1/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ q, payee: p || undefined }),
          signal: controller.signal,
        });
        const body = (await response.json()) as ApiVerdict | ApiError;
        if ("error" in body) setState({ kind: "error", message: body.error.message });
        else setState({ kind: "done", verdict: body });
        requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
        setState({ kind: "error", message: "Couldn't reach TrueVendor. Check your connection and try again." });
      }
    },
    [router],
  );

  useEffect(() => {
    if (initialQuery) void run(initialQuery, initialPayee);
    // Only on first load: later checks are explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void run(query, withPayee ? payee : "");
  }

  function tryExample(example: Example) {
    setQuery(example.q);
    setPayee(example.payee ?? "");
    setWithPayee(Boolean(example.payee));
    void run(example.q, example.payee ?? "");
  }

  return (
    <div>
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <label htmlFor="q" className="block font-semibold text-ink-strong">
          Seller&apos;s page, handle or number
        </label>
        <input
          id="q"
          name="q"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="instagram.com/ada.fashion"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="search"
          maxLength={200}
          className="block w-full rounded-xl border-2 border-rule bg-surface px-4 py-3.5 text-lg text-ink-strong placeholder:text-thread/60 focus:border-ink focus:outline-none"
        />

        {withPayee ? (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <label htmlFor="payee" className="block font-semibold text-ink-strong">
                Where they asked you to pay
              </label>
              <button
                type="button"
                onClick={() => {
                  setWithPayee(false);
                  setPayee("");
                }}
                className="inline-flex items-center gap-1 text-sm text-thread hover:text-ink"
              >
                <X className="size-4" aria-hidden /> Remove
              </button>
            </div>
            <input
              id="payee"
              name="payee"
              value={payee}
              onChange={(e) => setPayee(e.target.value)}
              placeholder="Wallet address or WhatsApp number"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={200}
              className="block w-full rounded-xl border-2 border-rule bg-surface px-4 py-3.5 font-mono text-base text-ink-strong placeholder:font-sans placeholder:text-thread/60 focus:border-ink focus:outline-none"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setWithPayee(true)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink underline-offset-4 hover:underline"
          >
            <Plus className="size-4" aria-hidden /> Also check the payment details they sent
          </button>
        )}

        <button
          type="submit"
          disabled={state.kind === "loading" || !query.trim()}
          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-ink-strong px-6 py-3.5 text-lg font-bold text-cloth hover:bg-ink disabled:opacity-50 sm:w-auto"
        >
          {state.kind === "loading" && <LoaderCircle className="size-5 animate-spin" aria-hidden />}
          {withPayee ? "Confirm payee" : "Check seller"}
        </button>
      </form>

      {examples.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-thread">Try</span>
          {examples.map((example) => (
            <button
              key={example.label}
              type="button"
              onClick={() => tryExample(example)}
              className="rounded-full border border-rule px-3 py-1 text-ink hover:border-ink"
            >
              {example.label}
            </button>
          ))}
        </div>
      )}

      <div ref={resultRef} className="scroll-mt-6 pt-10">
        {state.kind === "done" && <VerdictView key={state.verdict.checkedAt + state.verdict.headline} verdict={state.verdict} />}
        {state.kind === "error" && (
          <p role="alert" className="border-l-4 border-no-match pl-4 text-ink-strong">
            {state.message}
          </p>
        )}
      </div>
    </div>
  );
}
