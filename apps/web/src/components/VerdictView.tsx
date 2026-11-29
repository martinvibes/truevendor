import { plural } from "@truevendor/core";

import type { ApiVerdict } from "@/lib/api";

import { CharDiff } from "./CharDiff";
import { headlineOf } from "./check/bank";
import { BlankStamp } from "./check/BlankStamp";
import { CheckFoot } from "./check/CheckFoot";
import { PayeeCheck } from "./check/PayeeCheck";
import type { CheckFailure, PayeeState } from "./check/request";
import { Subject } from "./check/Subject";
import { QieLogo } from "./QieLogo";
import { PayoutList } from "./PayoutList";
import { Stamp } from "./Stamp";

/** Stamp 96 px on phones, 148 px from `sm`. The SVG scales; its attributes are only the default. */
const STAMP_SIZE = "[&>svg]:size-24 sm:[&>svg]:size-[148px]";

/** Same frame for every result: stamp on the left, meta row and headline on the right. */
function Frame({ mark, meta, children }: { mark: React.ReactNode; meta?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-x-4 gap-y-4 p-[18px] sm:grid-cols-[148px_minmax(0,1fr)] sm:gap-x-[30px] sm:gap-y-0 sm:pt-[26px] sm:pr-[30px] sm:pb-6 sm:pl-[26px]">
      <div className="col-start-1 row-start-1 sm:row-span-2 sm:self-center">{mark}</div>
      <div className="col-start-2 row-start-1 min-w-0 sm:self-end">{meta}</div>
      <div className="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:self-start">{children}</div>
    </div>
  );
}

/** Splits "This isn't @x. It's a look-alike." onto two lines, like a stamp's wording. */
function Headline({ text }: { text: string }) {
  return (
    <h2 className="mt-0 text-[1.25rem] leading-[1.2] text-ink sm:mt-2 sm:text-[1.5rem]">
      {text.split(/(?<=\.)\s+/).map((sentence, i) => (
        <span key={i} className="block">
          {/* A masked number (+234 *** *** 4567) reads as one thing, so it never breaks across lines. */}
          {sentence.split(/(\+\d{1,3}(?: [*\d]+)+)/).map((part, j) =>
            j % 2 ? (
              <span key={j} className="whitespace-nowrap">
                {part}
              </span>
            ) : (
              part
            ),
          )}
        </span>
      ))}
    </h2>
  );
}

const card = "panel overflow-hidden border-line-strong text-left";

/**
 * The verdict, opened in place under the search field: the stamp, what was checked, and on a
 * Match the only places to pay plus a check of the account they sent.
 */
export function VerdictView({
  verdict,
  query,
  payee = { kind: "idle" },
  onCheckPayee,
}: {
  verdict: ApiVerdict;
  /** The query as sent, so the card can name the platform it was read on. */
  query: string;
  payee?: PayeeState;
  onCheckPayee?: (value: string) => void;
}) {
  if (verdict.status === "invalid") {
    return (
      <article className={card} aria-label="Result">
        <Frame mark={<BlankStamp className="size-24 sm:size-[148px]" />}>
          <Headline text={verdict.headline} />
          <p className="mt-2 text-[0.95rem] text-ink-soft">{verdict.detail}</p>
        </Frame>
      </article>
    );
  }

  const top = verdict.suggestions[0];
  const vendor = verdict.vendor;
  const seller = vendor ?? (top ? { qieName: top.qieName, profileUrl: top.profileUrl } : null);
  const trace = payee.kind === "done" ? payee.verdict.trace : verdict.trace;

  return (
    <article className={card} aria-label="Result">
      <Frame
        mark={<Stamp status={verdict.status} size={148} animate className={STAMP_SIZE} />}
        meta={<Subject verdict={verdict} query={query} />}
      >
        <Headline text={headlineOf(verdict)} />
        <Under verdict={verdict} />
      </Frame>

      {verdict.status === "match" && vendor && (
        <section className="border-t border-line px-[18px] py-5 sm:px-[26px]" aria-label="Pay only here">
          <div className="rounded-[14px] border border-[color-mix(in_srgb,var(--match)_40%,transparent)] bg-surface-2 px-4 pt-3 pb-1">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <h3 className="font-sans text-[0.95rem] font-bold tracking-normal text-ink">Pay only here</h3>
              <span className="label inline-flex items-center gap-1.5 text-[0.75rem]">
                <QieLogo name="qie-id" size={14} />
                from {vendor.qieName}
              </span>
            </div>
            <PayoutList payouts={vendor.payouts} accounts={vendor.payeeAccounts} qieName={vendor.qieName} />
          </div>
          {/* Checking an account already answers "is this where I pay?", so there's nothing to add. */}
          {onCheckPayee && verdict.input.kind !== "address" && verdict.input.kind !== "bankAccount" && (
            <PayeeCheck state={payee} qieName={vendor.qieName} onCheck={onCheckPayee} />
          )}
        </section>
      )}

      {verdict.status !== "match" && payee.kind !== "idle" && (
        <p className="mx-[18px] mb-4 note text-sm text-ink-soft sm:mx-[26px]">
          We didn&apos;t check the account they sent, because this seller isn&apos;t verified.
        </p>
      )}

      <CheckFoot
        trace={trace}
        blockNumber={verdict.blockNumber}
        seller={seller ? { qieName: seller.qieName, href: pathOf(seller.profileUrl) } : null}
      />
    </article>
  );
}

/** One thing under the headline: the record on a Match, the diff on a Close match, what to do otherwise. */
function Under({ verdict }: { verdict: ApiVerdict }) {
  const top = verdict.suggestions[0];
  const vendor = verdict.vendor;

  if (verdict.status === "match" && vendor) {
    const { trades, distinctBuyers, openDisputes } = vendor.record;
    return (
      <p className="num mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[0.88rem] text-ink-soft">
        {trades > 0
          ? `${plural(trades, "co-signed delivery", "co-signed deliveries")} from ${plural(distinctBuyers, "buyer")}`
          : "No co-signed deliveries yet"}
        {openDisputes > 0 && <span className="chip chip-bad">{plural(openDisputes, "open dispute")}</span>}
      </p>
    );
  }

  if (verdict.status === "close_match" && top && verdict.input.value) {
    const address = verdict.input.kind === "address";
    return (
      <div className="mt-4 sm:mt-[18px]">
        <CharDiff
          checked={verdict.input.value}
          genuine={top.value}
          genuineLabel={`Verified · ${top.qieName}`}
          long={address}
        />
      </div>
    );
  }

  if (verdict.status === "unverified") {
    // A listed account at another bank, or one several sellers list, needs the API's own words.
    const specific = vendor || verdict.listedBy.length > 0;
    const advice =
      verdict.input.kind === "bankAccount"
        ? "Don't pay until they verify. Ask them for their TrueVendor link."
        : "Don't pay up front. Ask them for their TrueVendor link.";
    return <p className="mt-2 text-[0.95rem] text-ink-soft">{specific ? verdict.detail : advice}</p>;
  }

  return <p className="mt-2 text-[0.95rem] text-ink-soft">{verdict.detail}</p>;
}

/** Profile links come back absolute; keep navigation inside the app. */
function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

/** The card for a check that didn't come back. */
export function FailureView({ failure, onRetry }: { failure: CheckFailure; onRetry: () => void }) {
  return (
    <article className={card} aria-label="Result">
      <Frame mark={<BlankStamp glyph="failed" className="size-24 sm:size-[148px]" />}>
        <Headline text={failure.title} />
        <p className="mt-2 text-[0.95rem] text-ink-soft">{failure.detail}</p>
        <button type="button" onClick={onRetry} className="btn btn-ghost btn-sm mt-4">
          Try again
        </button>
      </Frame>
    </article>
  );
}

/** Holds the card's place while the chain is read. */
export function PendingView() {
  return (
    <article className={card} aria-label="Checking" aria-busy="true">
      <Frame mark={<span className="skeleton block size-24 rounded-full! sm:size-[148px]" />} meta={<span className="skeleton block h-6 w-48" />}>
        <span className="skeleton mt-1 block h-7 w-4/5 sm:mt-3" />
        <span className="skeleton mt-3 block h-4 w-1/2" />
      </Frame>
      <div className="border-t border-line px-[18px] py-4 sm:pl-[26px]">
        <span className="skeleton block h-4 w-56" />
      </div>
    </article>
  );
}
