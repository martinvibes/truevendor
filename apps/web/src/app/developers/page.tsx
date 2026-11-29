import { explorerAddressUrl, type VerdictStatus } from "@truevendor/core";
import type { Metadata } from "next";

import { QieLogo } from "@/components/QieLogo";
import type { ApiVerdict } from "@/lib/api";
import { deployment, SOURCE_URL } from "@/lib/config";
import { examplesFrom } from "@/lib/examples";
import { runCheck } from "@/server/check";
import { requestOrigin } from "@/server/origin";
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

const TOC = [
  ["check", "Check a seller"],
  ["confirm", "Confirm a payee"],
  ["verdicts", "Verdicts"],
  ["errors", "Errors"],
  ["receipts", "Record a delivery"],
  ["phone", "WhatsApp subject"],
  ["relay", "Gas sponsorship"],
  ["chain", "Read the chain"],
] as const;

interface Live {
  get: { q: string; verdict: ApiVerdict } | null;
  post: { q: string; payee: string; verdict: ApiVerdict } | null;
}

/** Real answers from the live registry, so the docs can't drift from the API. */
async function liveExamples(origin: string): Promise<Live> {
  try {
    const snapshot = await getSnapshot();
    const copycat = examplesFrom(snapshot)[1];
    const vendor = snapshot.vendors.find((v) => v.nameCurrent && v.payouts.length > 0);
    const payout = vendor?.payouts.find((p) => p.chain === "tron") ?? vendor?.payouts[0];
    const [get, post] = await Promise.all([
      copycat ? runCheck(copycat.q, undefined, origin).then((verdict) => ({ q: copycat.q, verdict })) : null,
      vendor && payout
        ? runCheck(vendor.qieName, payout.address, origin).then((verdict) => ({
            q: vendor.qieName,
            payee: payout.address,
            verdict,
          }))
        : null,
    ]);
    return { get, post };
  } catch {
    return { get: null, post: null };
  }
}

/** The fields a client reads first; the rest of the shape is the same as the GET response. */
function trimmed(verdict: ApiVerdict) {
  return {
    status: verdict.status,
    headline: verdict.headline,
    detail: verdict.detail,
    input: verdict.input,
    matchedBy: verdict.matchedBy,
    vendor: verdict.vendor && { qieName: verdict.vendor.qieName, profileUrl: verdict.vendor.profileUrl },
    blockNumber: verdict.blockNumber,
  };
}

export default async function DevelopersPage() {
  const origin = await requestOrigin();
  const live = await liveExamples(origin);
  const endpoint = `${origin}/api/v1/check`;
  const q = live.get?.q ?? "@ada_fashion";

  return (
    <div className="wrap py-10 sm:py-14">
      <div className="grid gap-10 lg:grid-cols-[200px_minmax(0,760px)] lg:gap-16">
        <nav aria-label="On this page" className="hidden lg:block">
          <ul className="sticky top-24 space-y-1 border-l border-line text-sm">
            {TOC.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="-ml-px block border-l border-transparent py-1 pl-4 text-ink-soft hover:border-gold-3 hover:text-ink">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <article className="docs min-w-0">
          <header>
            <p className="label inline-flex items-center gap-2">
              <QieLogo name="qie" size={16} />
              API v1 · QIE Mainnet
            </p>
            <h1 className="display pressed mt-3 text-[clamp(2rem,5vw,3rem)] leading-[1.04]">Check sellers from your app.</h1>
            <p className="lead">
              One endpoint answers what a buyer asks before paying: is this really the seller, and are these their
              payment details? Free, no API key, CORS on.
            </p>
          </header>

          <section id="check" aria-labelledby="check-title">
            <h2 id="check-title">Check a seller</h2>
            <Endpoint method="GET" path="/api/v1/check" />
            <p>
              <code className="inline">q</code> is what the buyer was given: an Instagram, TikTok, X, Facebook or Telegram
              link or handle, a wa.me link, a wallet address or a QIE ID.
            </p>
            <Code>{`curl "${endpoint}?q=${encodeURIComponent(q)}"`}</Code>
            {live.get ? (
              <>
                <h3>
                  Response <span className="font-normal text-ink-mute">· live, block {live.get.verdict.blockNumber}</span>
                </h3>
                <Code>{JSON.stringify(live.get.verdict, null, 2)}</Code>
              </>
            ) : (
              <p>A live example appears here once a seller is verified.</p>
            )}
            <p>
              Times are Unix seconds. The full type is{" "}
              <a href={`${SOURCE_URL}/blob/main/apps/web/src/lib/api.ts`}>ApiVerdict</a>; fields are only ever added
              within v1.
            </p>
          </section>

          <section id="confirm" aria-labelledby="confirm-title">
            <h2 id="confirm-title">Confirm a payee</h2>
            <Endpoint method="POST" path="/api/v1/check" />
            <p>
              Add <code className="inline">payee</code>: the account the seller asked to be paid to. Use POST for phone
              numbers, so they stay out of URLs and logs.
            </p>
            <Code>{`curl -X POST ${endpoint} \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify({ q: live.post?.q ?? "ada.qie", payee: live.post?.payee ?? "TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g" })}'`}</Code>
            {live.post && (
              <>
                <h3>
                  Response <span className="font-normal text-ink-mute">· live, trimmed</span>
                </h3>
                <Code>{JSON.stringify(trimmed(live.post.verdict), null, 2)}</Code>
              </>
            )}
          </section>

          <section id="verdicts" aria-labelledby="verdicts-title">
            <h2 id="verdicts-title">Verdicts</h2>
            <div className="-mx-1 overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">status</th>
                    <th scope="col">Means</th>
                    <th scope="col" className="hidden sm:table-cell">
                      Tell the buyer
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {STATUSES.map((s) => (
                    <tr key={s.status}>
                      <td className="align-top">
                        <code className="inline whitespace-nowrap">{s.status}</code>
                      </td>
                      <td className="align-top text-ink-soft">
                        {s.meaning}
                        <span className="mt-1 block text-ink-mute sm:hidden">{s.tell}</span>
                      </td>
                      <td className="hidden align-top text-ink-soft sm:table-cell">{s.tell}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Show <code className="inline">headline</code> and <code className="inline">detail</code> as they are:
              they&apos;re written for buyers. A verdict says who controls an account, not whether a person is honest.
            </p>
          </section>

          <section id="errors" aria-labelledby="errors-title">
            <h2 id="errors-title">Errors</h2>
            <p>
              Every error is <code className="inline">{`{"error": {"code", "message"}}`}</code>.
            </p>
            <ErrorTable rows={ERRORS} />
          </section>

          <section id="receipts" aria-labelledby="receipts-title">
            <h2 id="receipts-title">Record a delivery</h2>
            <Endpoint method="POST" path="/api/receipts" />
            <p>
              Records a receipt the seller signed and the buyer co-signed, and pays the gas.{" "}
              <code className="inline">payload</code> is the part of the <code className="inline">/r/…</code> link after{" "}
              <code className="inline">/r/</code>. 10 requests, then 5 a minute.
            </p>
            <Code>{`curl -X POST ${origin}/api/receipts \\
  -H "Content-Type: application/json" \\
  -d '{"payload": "<receipt link payload>", "buyerSignature": "0x…"}'`}</Code>
            <Code>{`{ "hash": "0x…" }`}</Code>
            <ErrorTable
              rows={[
                ["400", "invalid_receipt", "The link is malformed, expired, for another deployment or badly signed."],
                ["400", "InvalidBuyerSignature", "Not signed by the buyer the receipt names."],
                ["409", "OrderAlreadyRecorded", "This delivery is already on the record."],
                ["503", "relay_disabled", "Gas sponsorship is off. Call record() on the trade log from the buyer's wallet."],
              ]}
            />
          </section>

          <section id="phone" aria-labelledby="phone-title">
            <h2 id="phone-title">WhatsApp subject</h2>
            <Endpoint method="POST" path="/api/phone" />
            <p>
              Turns a WhatsApp number into the private subject stored on-chain, plus a masked hint. Sellers use it to
              request a WhatsApp binding; attesters use it to compare numbers. 10 requests, then 4 a minute.
            </p>
            <Code>{`curl -X POST ${origin}/api/phone \\
  -H "Content-Type: application/json" \\
  -d '{"phone": "<full number with country code>"}'`}</Code>
            <Code>{`{ "subject": "0x…", "hint": "+234 *** *** 4567" }`}</Code>
            <ErrorTable
              rows={[
                ["400", "invalid_phone", "Not a full phone number."],
                ["503", "not_configured", "WhatsApp verification isn't enabled on this deployment."],
              ]}
            />
          </section>

          <section id="relay" aria-labelledby="relay-title">
            <h2 id="relay-title">Gas sponsorship</h2>
            <Endpoint method="POST" path="/api/relay" />
            <p>
              Submits a signed ERC-2771 request through the forwarder and pays its gas. Only these calls are sponsored:{" "}
              <code className="inline">register</code>, <code className="inline">requestBinding</code>,{" "}
              <code className="inline">cancelRequest</code>, <code className="inline">revokeBinding</code> on the
              registry; <code className="inline">openDispute</code>, <code className="inline">withdrawDispute</code>,{" "}
              <code className="inline">respond</code> on the trade log. Attester and owner actions never are.
            </p>
            <Code>{`curl -X POST ${origin}/api/relay \\
  -H "Content-Type: application/json" \\
  -d '{"from": "0x…", "to": "0x…", "gas": "300000", "deadline": 1767225600, "data": "0x…", "signature": "0x…"}'`}</Code>
            <Code>{`{ "hash": "0x…" }`}</Code>
            <ErrorTable
              rows={[
                ["400", "invalid_signature", "The forwarder didn't verify the signature."],
                ["400", "bad_deadline", "The deadline has passed or is over an hour away."],
                ["403", "call_not_allowed", "That call isn't sponsored."],
                ["422", "<revert name>", "The call would revert; the message says why."],
              ]}
            />
          </section>

          {deployment && (
            <section id="chain" aria-labelledby="chain-title">
              <h2 id="chain-title">Read the chain</h2>
              <p>
                Everything the API says can be checked on QIE Mainnet (chain 1990).{" "}
                <code className="inline">lookup(platform, keccak256(handle))</code> returns the seller bound to a page
                and whether the binding is active.
              </p>
              <div className="-mx-1 overflow-x-auto">
                <table className="table">
                  <tbody>
                    {(
                      [
                        ["Registry", deployment.registry],
                        ["Trade log", deployment.tradeLog],
                        ["QIE ID adapter", deployment.qieIdAdapter],
                        ["Forwarder", deployment.forwarder],
                      ] as const
                    ).map(([label, address]) => (
                      <tr key={label}>
                        <td className="whitespace-nowrap text-ink-soft">{label}</td>
                        <td>
                          <a href={explorerAddressUrl(address)} className="addr">
                            {address}
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </article>
      </div>
    </div>
  );
}

function Endpoint({ method, path }: { method: "GET" | "POST"; path: string }) {
  return (
    <p className="flex items-center gap-2.5">
      <span className={`chip font-mono ${method === "GET" ? "chip-ok" : "chip-wait"}`}>{method}</span>
      <code className="font-mono text-ink">{path}</code>
    </p>
  );
}

function ErrorTable({ rows }: { rows: readonly (readonly [string, string, string])[] }) {
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="table">
        <tbody>
          {rows.map(([status, code, meaning]) => (
            <tr key={code}>
              <td className="num w-12 align-top text-ink-soft">{status}</td>
              <td className="align-top">
                <code className="inline whitespace-nowrap">{code}</code>
                <span className="mt-1.5 block text-ink-soft sm:hidden">{meaning}</span>
              </td>
              <td className="hidden align-top text-ink-soft sm:table-cell">{meaning}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Code({ children }: { children: string }) {
  return (
    <pre className="code my-3">
      <code>{children}</code>
    </pre>
  );
}
