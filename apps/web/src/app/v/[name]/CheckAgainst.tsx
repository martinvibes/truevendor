"use client";

import { parseIdentifier, shareableQuery } from "@truevendor/core";
import { ScanSearch } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Stamp } from "@/components/Stamp";
import type { ApiError, ApiVerdict } from "@/lib/api";

type Result =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "verdict"; verdict: ApiVerdict }
  | { kind: "error"; message: string };

/**
 * "Check something they sent": confirms a page, number or address against this seller.
 * Anything with a shareable form goes to the counter as `/?q=<seller>&payee=<it>`. Phone numbers
 * never enter a URL: they are checked here with a POST and the answer shows in place.
 */
export function CheckAgainst({ qieName }: { qieName: string }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [result, setResult] = useState<Result>({ kind: "idle" });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const input = value.trim();
    if (!input) return;

    const identifier = parseIdentifier(input);
    if (identifier.kind === "unknown") return setResult({ kind: "error", message: identifier.reason });

    const shareable = shareableQuery(identifier);
    if (shareable) {
      router.push(`/?${new URLSearchParams({ q: qieName, payee: shareable }).toString()}`);
      return;
    }

    setResult({ kind: "busy" });
    try {
      const response = await fetch("/api/v1/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q: qieName, payee: input }),
      });
      const body = (await response.json()) as ApiVerdict | ApiError;
      setResult("error" in body ? { kind: "error", message: body.error.message } : { kind: "verdict", verdict: body });
    } catch {
      setResult({ kind: "error", message: "Couldn't reach TrueVendor. Try again." });
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2.5" role="search" aria-label={`Check against ${qieName}`}>
      <label htmlFor="they-sent" className="label block">
        Check something they sent
      </label>
      <div className="search">
        <ScanSearch className="size-5 shrink-0 text-ink-mute" aria-hidden />
        <input
          id="they-sent"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (result.kind === "error") setResult({ kind: "idle" });
          }}
          placeholder="Paste what they sent"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        <button type="submit" className="btn btn-primary" disabled={result.kind === "busy"}>
          Check
        </button>
      </div>
      <div aria-live="polite">
        <Outcome result={result} />
      </div>
    </form>
  );
}

function Outcome({ result }: { result: Result }) {
  switch (result.kind) {
    case "idle":
      return null;
    case "busy":
      return (
        <div className="panel flex items-center gap-4 p-4" aria-label="Checking">
          <span className="skeleton size-16 shrink-0 rounded-full" />
          <span className="flex-1 space-y-2">
            <span className="skeleton block h-4 w-3/4" />
            <span className="skeleton block h-3 w-1/2" />
          </span>
        </div>
      );
    case "error":
      return <p className="note note-bad text-sm text-ink">{result.message}</p>;
    case "verdict":
      return (
        <div className="panel animate-rise flex items-center gap-4 p-4">
          <Stamp status={result.verdict.status} size={72} />
          <div className="min-w-0">
            <p className="font-semibold text-ink">{result.verdict.headline}</p>
            <p className="mt-0.5 text-sm text-ink-soft">{result.verdict.detail}</p>
          </div>
        </div>
      );
  }
}
