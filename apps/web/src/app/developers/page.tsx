import { checkIdentifier, explorerAddressUrl, type VerdictStatus } from "@truevendor/core";
import type { Metadata } from "next";

import { toApiVerdict, type ApiVerdict } from "@/lib/api";
import { deployment, SOURCE_URL } from "@/lib/config";
import { examplesFrom } from "@/lib/examples";
import { requestOrigin } from "@/server/origin";
import { phoneCommitment } from "@/server/secrets";
import { getSnapshot } from "@/server/snapshot";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "API",
  description: "Add Confirmation of Payee for social-commerce sellers to your app, bot or marketplace.",
};

const STATUSES: { status: VerdictStatus; meaning: string; tell: string }[] = [
  {
    status: "match",
    meaning: "The page, number, wallet or QIE ID belongs to a verified seller, or the payee is one of their QIE ID payout addresses.",
    tell: "Show the seller's QIE ID and the payout addresses from the response.",
  },
  {
    status: "close_match",
    meaning: "It imitates a verified seller: a near-identical handle, or a wallet with the same first and last characters.",
    tell: "Warn clearly and point to the genuine seller in suggestions.",
  },
  {
    status: "no_match",
    meaning: "The seller is verified, but the payee isn't theirs.",
    tell: "Tell the buyer not to pay these details.",
  },
  {
    status: "unverified",
    meaning: "Nothing on TrueVendor vouches for it. That isn't proof of fraud.",
    tell: "Suggest paying on delivery or asking the seller to verify.",
  },
  {
    status: "invalid",
    meaning: "The input isn't a handle, link, phone number, address or QIE ID. The detail field says what's wrong.",
    tell: "Show the detail and ask for the input again.",
  },
];

const ERRORS = [
  ["400", "invalid_request", "q is missing or longer than 200 characters."],
  ["429", "rate_limited", "Over 30 requests a minute from one IP. Wait for the Retry-After seconds."],
  ["502", "chain_unavailable", "QIE Mainnet didn't respond. Retry, and don't treat it as a verdict."],
  ["503", "not_configured", "This deployment has no registry configured."],
] as const;

async function liveExample(origin: string): Promise<{ q: string; verdict: ApiVerdict } | null> {
  try {
    const snapshot = await getSnapshot();
    const example = examplesFrom(snapshot)[1];
    if (!example) return null;
    const verdict = checkIdentifier(example.q, snapshot, { phoneCommitment: phoneCommitment() ?? undefined });
    return { q: example.q, verdict: toApiVerdict(verdict, snapshot, origin) };
  } catch {
    return null;
  }
}

export default async function DevelopersPage() {
  const origin = await requestOrigin();
  const example = await liveExample(origin);
  const q = example?.q ?? "@ada_fashion";
  const endpoint = `${origin}/api/v1/check`;

  return (
    <article className="space-y-12 pt-10 sm:pt-16">
      <header className="space-y-4">
        <h1 className="wide text-4xl leading-[0.95] font-extrabold text-ink-strong sm:text-5xl">Check sellers from your app.</h1>
        <p className="measure text-lg">
          One endpoint answers the question a buyer asks before paying: is this really the seller, and are these their
          payment details? Free, no API key, CORS enabled, answered live from QIE Mainnet.
        </p>
      </header>

      <section className="space-y-4" aria-labelledby="request">
        <h2 id="request" className="wide text-xl font-bold text-ink-strong">
          Request
        </h2>
        <p className="measure">
          <code className="font-mono text-ink-strong">q</code> is what the buyer was given: an Instagram, TikTok, X,
          Facebook or Telegram link or handle, a WhatsApp number or wa.me link, a wallet address, or a QIE ID. Add{" "}
          <code className="font-mono text-ink-strong">payee</code> with the payment details the seller sent to confirm
          they belong to that seller.
        </p>
        <Code>{`curl "${endpoint}?q=${encodeURIComponent(q)}"`}</Code>
        <p className="measure">Send phone numbers with POST so they stay out of URLs and logs:</p>
        <Code>{`curl -X POST ${endpoint} \\
  -H "Content-Type: application/json" \\
  -d '{"q": "0803 123 4567", "payee": "TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g"}'`}</Code>
      </section>

      <section className="space-y-4" aria-labelledby="statuses">
        <h2 id="statuses" className="wide text-xl font-bold text-ink-strong">
          Verdicts
        </h2>
        <dl className="divide-y divide-rule border-y border-rule">
          {STATUSES.map((s) => (
            <div key={s.status} className="grid gap-1 py-4 sm:grid-cols-[9rem_1fr] sm:gap-4">
              <dt className="font-mono font-semibold text-ink-strong">{s.status}</dt>
              <dd className="space-y-1">
                <p>{s.meaning}</p>
                <p className="text-sm text-thread">{s.tell}</p>
              </dd>
            </div>
          ))}
        </dl>
        <p className="measure text-sm text-thread">
          Show <code className="font-mono">headline</code> and <code className="font-mono">detail</code> as they are:
          they&apos;re written for buyers. TrueVendor never calls anyone a scammer. A verdict says who controls an
          account, not whether a person is honest.
        </p>
      </section>

      <section className="space-y-4" aria-labelledby="response">
        <h2 id="response" className="wide text-xl font-bold text-ink-strong">
          Response
        </h2>
        {example ? (
          <>
            <p className="measure">
              A live answer for <code className="font-mono text-ink-strong">{example.q}</code>, read from block{" "}
              {example.verdict.blockNumber}:
            </p>
            <Code>{JSON.stringify(example.verdict, null, 2)}</Code>
          </>
        ) : (
          <p className="measure">A live example appears here once a seller is verified.</p>
        )}
        <p className="measure text-sm text-thread">
          Times are Unix seconds. The full type is{" "}
          <a className="underline underline-offset-4" href={`${SOURCE_URL}/blob/main/apps/web/src/lib/api.ts`}>
            ApiVerdict
          </a>
          ; fields are only ever added within v1.
        </p>
      </section>

      <section className="space-y-4" aria-labelledby="errors">
        <h2 id="errors" className="wide text-xl font-bold text-ink-strong">
          Errors
        </h2>
        <p className="measure">
          Errors return <code className="font-mono">{`{"error": {"code", "message"}}`}</code>.
        </p>
        <dl className="divide-y divide-rule border-y border-rule">
          {ERRORS.map(([status, code, meaning]) => (
            <div key={code} className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr] sm:gap-4">
              <dt className="font-mono text-ink-strong">
                {status} {code}
              </dt>
              <dd>{meaning}</dd>
            </div>
          ))}
        </dl>
      </section>

      {deployment && (
        <section className="space-y-4" aria-labelledby="onchain">
          <h2 id="onchain" className="wide text-xl font-bold text-ink-strong">
            Read the chain directly
          </h2>
          <p className="measure">
            The API is a convenience. Everything it says can be checked against the contracts on QIE Mainnet (chain
            1990): <code className="font-mono">lookup(platform, keccak256(handle))</code> returns the seller bound to a
            page and whether the binding is active.
          </p>
          <dl className="divide-y divide-rule border-y border-rule text-sm">
            {(
              [
                ["Registry", deployment.registry],
                ["Trade log", deployment.tradeLog],
                ["QIE ID adapter", deployment.qieIdAdapter],
                ["Forwarder", deployment.forwarder],
              ] as const
            ).map(([label, address]) => (
              <div key={label} className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr] sm:gap-4">
                <dt className="text-thread">{label}</dt>
                <dd>
                  <a href={explorerAddressUrl(address)} className="font-mono break-all underline underline-offset-4">
                    {address}
                  </a>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </article>
  );
}

function Code({ children }: { children: string }) {
  return (
    <pre className="-mx-4 overflow-x-auto bg-surface px-4 py-4 font-mono text-[0.8rem] leading-relaxed text-ink-strong sm:mx-0 sm:rounded-xl">
      <code>{children}</code>
    </pre>
  );
}
