import type { ApiError, ApiVerdict } from "@/lib/api";

/** Why a check didn't come back, in words a buyer can act on. */
export interface CheckFailure {
  title: string;
  detail: string;
}

export type CheckResult = { ok: true; verdict: ApiVerdict } | { ok: false; failure: CheckFailure };

/** The payee check under a Match: the account they sent, checked against the seller. */
export type PayeeState =
  | { kind: "idle" }
  | { kind: "loading"; value: string }
  | { kind: "done"; value: string; verdict: ApiVerdict }
  | { kind: "error"; value: string; failure: CheckFailure };

const FAILURES: Record<string, CheckFailure> = {
  rate_limited: { title: "Too many checks at once", detail: "Wait a few seconds, then try again." },
  chain_unavailable: { title: "Couldn't reach QIE Mainnet", detail: "The network is slow right now. Try again in a moment." },
  not_configured: { title: "Checks are offline", detail: "This copy of TrueVendor isn't connected to its contracts yet." },
};

const OFFLINE: CheckFailure = {
  title: "Couldn't reach TrueVendor",
  detail: "Check your connection, then try again.",
};

/** POSTs a check, so phone numbers stay out of URLs and server logs. Rethrows aborts. */
export async function postCheck(q: string, payee: string | undefined, signal: AbortSignal): Promise<CheckResult> {
  let body: ApiVerdict | ApiError;
  try {
    const response = await fetch("/api/v1/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q, payee: payee || undefined }),
      signal,
    });
    body = (await response.json()) as ApiVerdict | ApiError;
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    return { ok: false, failure: OFFLINE };
  }
  if ("error" in body) {
    return {
      ok: false,
      failure: FAILURES[body.error.code] ?? { title: "That check didn't go through", detail: body.error.message },
    };
  }
  return { ok: true, verdict: body };
}
