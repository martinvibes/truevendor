import {
  decodeCurrency,
  explorerAddressUrl,
  formatAmount,
  formatDate,
  shortenAddress,
  vendorSignals,
} from "@truevendor/core";
import type { Metadata } from "next";
import Link from "next/link";

import { ConfirmDelivery } from "@/components/receipt/ConfirmDelivery";
import { DisputePanel } from "@/components/receipt/DisputePanel";
import { SignalList } from "@/components/SignalList";
import { profilePath } from "@/lib/api";
import { getReader } from "@/server/chain";
import { checkOffer, recordedTrade } from "@/server/receipts";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Confirm delivery",
  description: "Confirm a delivery from a TrueVendor seller.",
  robots: { index: false, follow: false },
};

interface Props {
  params: Promise<{ payload: string }>;
}

export default async function ReceiptPage({ params }: Props) {
  const { payload } = await params;
  const check = await checkOffer(payload);

  if (!check.ok) {
    return (
      <section className="space-y-4 pt-10 sm:pt-16">
        <h1 className="wide text-3xl font-extrabold text-ink-strong">This receipt can&apos;t be used</h1>
        <p className="measure text-lg">{check.reason}</p>
        <p className="measure text-thread">
          Don&apos;t confirm anything from this link. If you&apos;re still waiting on an order, check the seller first.
        </p>
        <Link href="/" className="inline-block font-semibold underline underline-offset-4">
          Check a seller
        </Link>
      </section>
    );
  }

  const { offer, recorded } = check;
  const { receipt } = offer;
  const [vendor, trade] = await Promise.all([
    getReader().loadVendor(receipt.vendor),
    recorded ? recordedTrade(offer) : null,
  ]);
  const sellerName = vendor?.qieName || shortenAddress(receipt.vendor);
  const amount = formatAmount(receipt.amount, decodeCurrency(receipt.currency));

  return (
    <article className="space-y-10 pt-10 sm:pt-16">
      <header className="space-y-2">
        <h1 className="wide text-4xl leading-[0.95] font-extrabold text-ink-strong sm:text-5xl">
          {recorded ? "Delivery confirmed." : "Did it arrive?"}
        </h1>
        <p className="measure text-lg">
          {recorded
            ? `This delivery is on ${sellerName}'s public record.`
            : `${sellerName} says they delivered your order. Confirm only once it's in your hands.`}
        </p>
      </header>

      <dl className="divide-y divide-rule border-y border-rule">
        <Row term="Seller">
          {vendor?.qieName ? (
            <Link href={profilePath(vendor.qieName)} className="font-semibold text-ink-strong underline underline-offset-4">
              {vendor.qieName}
            </Link>
          ) : (
            <a href={explorerAddressUrl(receipt.vendor)} className="font-mono">
              {shortenAddress(receipt.vendor)}
            </a>
          )}
        </Row>
        <Row term="Order">{offer.description}</Row>
        <Row term="Amount">
          <span className="font-semibold text-ink-strong">{amount}</span>
        </Row>
        <Row term="Buyer wallet">
          <span className="font-mono">{shortenAddress(receipt.buyer)}</span>
        </Row>
        {!recorded && <Row term="Link expires">{formatDate(Number(receipt.deadline))}</Row>}
      </dl>

      {vendor && (
        <section className="space-y-3" aria-labelledby="seller">
          <h2 id="seller" className="wide text-xl font-bold text-ink-strong">
            About the seller
          </h2>
          <SignalList signals={vendorSignals(vendor, Math.floor(Date.now() / 1000))} />
        </section>
      )}

      {!recorded && <ConfirmDelivery payload={payload} sellerName={sellerName} />}
      {trade && (
        <DisputePanel
          tradeId={trade.tradeId}
          buyer={receipt.buyer}
          sellerName={sellerName}
          dispute={trade.dispute}
          disputeClosesAt={trade.disputeClosesAt}
        />
      )}
    </article>
  );
}

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-3 py-3.5">
      <dt className="text-thread">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}
