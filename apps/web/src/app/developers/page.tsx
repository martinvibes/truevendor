import { explorerAddressUrl, QUSDC_ADDRESS, type EscrowView, type VerdictStatus } from "@truevendor/core";
import type { Metadata } from "next";

import { QieLogo } from "@/components/QieLogo";
import { profilePath, toApiEscrow, toApiQieQuote, type ApiQieQuote, type ApiVerdict } from "@/lib/api";
import { deployment, SOURCE_URL } from "@/lib/config";
import { examplesFrom } from "@/lib/examples";
import { runCheck } from "@/server/check";
import { protectedPayReader } from "@/server/escrow";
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
    meaning:
      "The page, number, wallet or QIE ID belongs to a verified seller, or the payee is one of their QIE ID payout addresses or published bank accounts.",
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
    meaning:
      "The input isn't a handle, link, phone number, bank account, address or QIE ID. The detail field says what's wrong.",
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
  ["bank", "Bank accounts"],
  ["verdicts", "Verdicts"],
  ["errors", "Errors"],
  ["receipts", "Record a delivery"],
  ["escrow", "Protected payments"],
  ["phone", "WhatsApp subject"],
  ["relay", "Gas sponsorship"],
  ["chain", "Read the chain"],
] as const;

interface Live {
  get: { q: string; verdict: ApiVerdict } | null;
  post: { q: string; payee: string; verdict: ApiVerdict } | null;
}

/** 25 QUSDC, in its 6-decimal units. */
const QUOTE_AMOUNT = 25_000_000n;

/** A live QIE price for 25 QUSDC, or null when ProtectedPay isn't deployed or the chain is down. */
async function liveQuote(): Promise<ApiQieQuote | null> {
  try {
    const reader = protectedPayReader();
    return reader ? toApiQieQuote(QUOTE_AMOUNT, await reader.quoteQie(QUOTE_AMOUNT)) : null;
  } catch {
    return null;
  }
}

/** An escrow two days after funding, run through the API's own serialiser so the shape can't drift. */
function sampleEscrow(now: number) {
  const fundedAt = now - 2 * 86_400;
  const escrow: EscrowView = {
    id: "0x…",
    vendor: "0x…",
    buyer: "0x…",
    orderHash: "0x…",
    amount: QUOTE_AMOUNT,
    status: "funded",
    fundedAt,
    releaseAfter: fundedAt + 14 * 86_400,
    deadline: fundedAt + 7 * 86_400,
    closedAt: 0,
    refunded: 0n,
    qieSpent: 0n,
    reason: "",
    response: "",
    resolution: "",
  };
  return { escrow: toApiEscrow(escrow, now) };
}

/** A bank account payee check, trimmed to the fields that differ from other inputs. */
function sampleBankVerdict(origin: string) {
  return {
    status: "match",
    headline: "GTBank ····6789 is on ada.qie's pass",
    input: { kind: "bankAccount", label: "GTBank ····6789", value: null },
    matchedBy: "bank_account",
    listedBy: [{ qieName: "ada.qie", profileUrl: origin + profilePath("ada.qie") }],
    vendor: {
      qieName: "ada.qie",
      payeeAccounts: [
        { subject: "0x…", display: "GTBank ····6789", bank: "gtbank", bankName: "GTBank", last4: "6789", addedAt: 1796400000 },
      ],
    },
  };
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
  const [live, quote] = await Promise.all([liveExamples(origin), liveQuote()]);
  const now = Math.floor(Date.now() / 1000);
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
              link or handle, a wa.me link, a wallet address, a QIE ID or a bank account number (POST only).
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
              numbers and bank accounts, so they stay out of URLs and logs.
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

          <section id="bank" aria-labelledby="bank-title">
            <h2 id="bank-title">Bank accounts</h2>
            <p>
              Sellers publish their own Nigerian bank accounts (10-digit NUBAN), and no attester checks them. Only a
              keyed hash and a masked label go on-chain, so send account numbers with POST only, never in a URL.
            </p>
            <p>
              As <code className="inline">q</code>, an account number asks which verified seller published it. As{" "}
              <code className="inline">payee</code>, it asks whether it&apos;s on that seller&apos;s list. Add the
              bank&apos;s name: the same number at another bank is someone else&apos;s account.
            </p>
            <Code>{`curl -X POST ${endpoint} \\
  -H "Content-Type: application/json" \\
  -d '{"q": "ada.qie", "payee": "<account number> GTBank"}'`}</Code>
            <h3>
              Response <span className="font-normal text-ink-mute">· trimmed</span>
            </h3>
            <Code>{JSON.stringify(sampleBankVerdict(origin), null, 2)}</Code>
            <div className="-mx-1 overflow-x-auto">
              <table className="table">
                <tbody>
                  {(
                    [
                      [
                        "input.kind",
                        <>
                          <code className="inline">bankAccount</code>. The label is masked and value is null.
                        </>,
                      ],
                      [
                        "matchedBy",
                        <>
                          <code className="inline">bank_account</code> when the account is on the seller&apos;s list.
                        </>,
                      ],
                      [
                        "listedBy",
                        <>
                          Every verified seller that published the number. More than one means it can&apos;t tell you
                          who you&apos;re paying, so the status is unverified.
                        </>,
                      ],
                      [
                        "vendor.payeeAccounts",
                        <>
                          The seller&apos;s published accounts: subject, display, bank, bankName, last4 and addedAt.
                        </>,
                      ],
                    ] as const
                  ).map(([field, meaning]) => (
                    <tr key={field}>
                      <td className="align-top">
                        <code className="inline whitespace-nowrap">{field}</code>
                        <span className="mt-1.5 block text-ink-soft sm:hidden">{meaning}</span>
                      </td>
                      <td className="hidden align-top text-ink-soft sm:table-cell">{meaning}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h3>Publish an account</h3>
            <Endpoint method="POST" path="/api/bank-account" />
            <p>
              Turns an account number into its private on-chain subject and the masked label. Sellers publish both with{" "}
              <code className="inline">addPayeeAccount(subject, display)</code> on the registry.{" "}
              <code className="inline">bank</code> is optional when the account text names it. 10 requests, then 4 a
              minute.
            </p>
            <Code>{`curl -X POST ${origin}/api/bank-account \\
  -H "Content-Type: application/json" \\
  -d '{"account": "<10-digit account number>", "bank": "gtbank"}'`}</Code>
            <Code>{`{ "subject": "0x…", "display": "GTBank ····6789", "bank": "gtbank" }`}</Code>
            <ErrorTable
              rows={[
                ["400", "invalid_account", "Not a 10-digit account number."],
                ["400", "unknown_bank", "The bank isn't one we recognise."],
                ["503", "not_configured", "Bank account checks aren't enabled on this deployment."],
              ]}
            />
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
                ["409", "EscrowOpen", "The payment is held by ProtectedPay. Confirm it with /api/escrow/confirm."],
                ["503", "relay_disabled", "Gas sponsorship is off. Call record() on the trade log from the buyer's wallet."],
              ]}
            />
          </section>

          <section id="escrow" aria-labelledby="escrow-title">
            <h2 id="escrow-title">Protected payments</h2>
            <p>
              A protected receipt link is priced in QUSDC. The buyer pays it into ProtectedPay, where it&apos;s held
              until they confirm delivery. A dispute freezes it until the seller refunds or a reviewer splits it. Amounts
              are strings in the token&apos;s smallest unit: QUSDC has 6 decimals, QIE 18.
            </p>

            <h3>Read a payment</h3>
            <Endpoint method="GET" path="/api/escrow" />
            <p>
              Pass <code className="inline">id</code>, <code className="inline">vendor</code> and{" "}
              <code className="inline">orderHash</code>, or just <code className="inline">vendor</code> or{" "}
              <code className="inline">buyer</code> for their latest, newest first (<code className="inline">limit</code>{" "}
              up to 50, default 20). It answers <code className="inline">{`{"escrow": … | null}`}</code> or{" "}
              <code className="inline">{`{"escrows": […]}`}</code>.
            </p>
            <Code>{`curl "${origin}/api/escrow?vendor=0x…&orderHash=0x…"`}</Code>
            <Code>{JSON.stringify(sampleEscrow(now), null, 2)}</Code>
            <p>
              <code className="inline">status</code> is <code className="inline">funded</code> (held),{" "}
              <code className="inline">disputed</code> (frozen), <code className="inline">confirmed</code> or{" "}
              <code className="inline">claimed</code> (paid to the seller), <code className="inline">refunded</code>, or{" "}
              <code className="inline">resolved</code> (split by a reviewer; <code className="inline">refunded</code>{" "}
              is the buyer&apos;s share). <code className="inline">actions</code> says what can be done right now.
            </p>

            <h3>Price it in QIE</h3>
            <Endpoint method="GET" path="/api/escrow/quote" />
            <p>
              What paying <code className="inline">amount</code> QUSDC in QIE costs now, swapped on QIEDEX and bounded by
              the QIE/USD oracle. Send <code className="inline">suggestedValue</code> as the value of{" "}
              <code className="inline">fundWithQie</code>; unused QIE is refunded. <code className="inline">payable</code>{" "}
              is false while the price is stale or the pool can&apos;t fill it.
            </p>
            <Code>{`curl "${origin}/api/escrow/quote?amount=${QUOTE_AMOUNT}"`}</Code>
            {quote && (
              <>
                <h3>
                  Response <span className="font-normal text-ink-mute">· live, 25 QUSDC</span>
                </h3>
                <Code>{JSON.stringify(quote, null, 2)}</Code>
              </>
            )}

            <h3>Confirm delivery</h3>
            <Endpoint method="POST" path="/api/escrow/confirm" />
            <p>
              Releases the payment to the seller and records the co-signed trade, and pays the gas.{" "}
              <code className="inline">buyerSignature</code> is the buyer&apos;s signature of the receipt, as for{" "}
              <code className="inline">/api/receipts</code>. 10 requests, then 5 a minute.
            </p>
            <Code>{`curl -X POST ${origin}/api/escrow/confirm \\
  -H "Content-Type: application/json" \\
  -d '{"payload": "<receipt link payload>", "buyerSignature": "0x…"}'`}</Code>
            <Code>{`{ "hash": "0x…", "escrowId": "0x…" }`}</Code>
            <ErrorTable
              rows={[
                ["400", "invalid_receipt", "The link is malformed, for another deployment or badly signed."],
                ["400", "not_protected", "Not a protected link. Record it with /api/receipts."],
                ["400", "InvalidBuyerSignature", "Not signed by the buyer the receipt names."],
                ["404", "not_funded", "The buyer hasn't paid it into ProtectedPay yet."],
                ["409", "EscrowNotOpen", "It's already released or refunded."],
                ["503", "relay_disabled", "Gas sponsorship is off. Call confirmDelivery() from the buyer's wallet."],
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
              <code className="inline">cancelRequest</code>, <code className="inline">revokeBinding</code>,{" "}
              <code className="inline">addPayeeAccount</code>, <code className="inline">removePayeeAccount</code> on
              the registry; <code className="inline">openDispute</code>,{" "}
              <code className="inline">withdrawDispute</code>, <code className="inline">respond</code> on the trade log;{" "}
              <code className="inline">fund</code>,{" "}
              <code className="inline">openDispute</code>, <code className="inline">respond</code>,{" "}
              <code className="inline">refund</code>, <code className="inline">claim</code> on ProtectedPay. Attester
              and owner actions never are, and neither is <code className="inline">fundWithQie</code>, which spends the
              buyer&apos;s QIE.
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
                        ...(deployment.protectedPay
                          ? ([
                              ["ProtectedPay", deployment.protectedPay],
                              ["QUSDC", QUSDC_ADDRESS],
                            ] as const)
                          : []),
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
