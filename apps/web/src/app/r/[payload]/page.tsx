import {
  daysBetween,
  decodeCurrency,
  explorerAddressUrl,
  formatAmount,
  formatDate,
  NEW_SELLER_DAYS,
  plural,
  shortenAddress,
  type VendorProfile,
} from "@truevendor/core";
import { Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ConfirmDelivery } from "@/components/receipt/ConfirmDelivery";
import { DisputePanel } from "@/components/receipt/DisputePanel";
import { ProtectionSlot } from "@/components/receipt/ProtectionSlot";
import { Seal } from "@/components/Seal";
import { Stamp } from "@/components/Stamp";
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

  if (!check.ok) return <Unusable reason={check.reason} />;

  const { offer, recorded } = check;
  const { receipt } = offer;
  const [vendor, trade] = await Promise.all([
    getReader().loadVendor(receipt.vendor),
    recorded ? recordedTrade(offer) : null,
  ]);
  const sellerName = vendor?.qieName || shortenAddress(receipt.vendor);
  const amount = formatAmount(receipt.amount, decodeCurrency(receipt.currency));

  return (
    <div className="wrap-narrow space-y-6 py-10 sm:py-14">
      <header>
        <h1 className="display text-[clamp(2rem,6vw,3rem)] leading-[1.04]">
          {recorded ? "Delivery confirmed." : "Did it arrive?"}
        </h1>
        {recorded ? (
          <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-ink-soft">
            <span className="chip chip-ok">
              <Check className="size-3.5" aria-hidden strokeWidth={3} />
              Co-signed
            </span>
            <span className="num">
              {vendor && vendor.record.trades > 0
                ? `${plural(vendor.record.trades, "co-signed delivery", "co-signed deliveries")} on ${sellerName}'s record`
                : `On ${sellerName}'s public record`}
            </span>
          </p>
        ) : (
          <p className="mt-3 text-ink-soft">Confirm only once it&apos;s in your hands.</p>
        )}
      </header>

      <section className="panel" aria-label="The order">
        <SellerRow vendor={vendor} address={receipt.vendor} />
        <div className="border-t border-line px-4 py-5 sm:px-6">
          <p className="label">Order</p>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <p className="min-w-0 text-lg font-semibold break-words text-ink sm:text-xl">{offer.description}</p>
            <p className="display num text-[1.75rem] leading-none sm:text-[2rem]">{amount}</p>
          </div>
        </div>
        <dl className="grid grid-cols-2 border-t border-line text-sm">
          <div className="px-4 py-3.5 sm:px-6">
            <dt className="label">{recorded ? "Recorded" : "Confirm by"}</dt>
            <dd className="num mt-0.5 text-ink">
              {recorded && trade ? formatDate(trade.recordedAt) : formatDate(Number(receipt.deadline))}
            </dd>
          </div>
          <div className="border-l border-line px-4 py-3.5 sm:px-6">
            <dt className="label">Buyer wallet</dt>
            <dd className="mt-0.5 font-mono text-ink">{shortenAddress(receipt.buyer)}</dd>
          </div>
        </dl>
      </section>

      {/* PAY WITH PROTECTION: reserved for the ProtectedPay escrow, before the co-sign. See ProtectionSlot. */}
      {!recorded && <ProtectionSlot />}

      {!recorded && <ConfirmDelivery payload={payload} sellerName={sellerName} />}
      {trade && <DisputePanel trade={trade} sellerName={sellerName} />}
    </div>
  );
}

/** Who sent the receipt: the seal and their name when verified, a plain address when not. */
function SellerRow({ vendor, address }: { vendor: VendorProfile | null; address: `0x${string}` }) {
  if (!vendor?.qieName) {
    return (
      <div className="flex items-center gap-4 px-4 py-4 sm:px-6">
        <Stamp status="unverified" size={52} />
        <div className="min-w-0 flex-1">
          <a href={explorerAddressUrl(address)} className="font-mono font-medium text-ink underline decoration-line-strong underline-offset-4">
            {shortenAddress(address)}
          </a>
          <p className="text-sm text-ink-soft">Not a verified seller</p>
        </div>
      </div>
    );
  }

  const now = Math.floor(Date.now() / 1000);
  const { trades, openDisputes } = vendor.record;
  return (
    <div className="flex items-center gap-4 px-4 py-4 sm:px-6">
      {vendor.nameCurrent ? <Seal size={52} /> : <Stamp status="unverified" size={52} />}
      <div className="min-w-0 flex-1">
        <Link
          href={profilePath(vendor.qieName)}
          className="display text-lg break-all text-ink underline decoration-line-strong underline-offset-4 hover:decoration-gold-3"
        >
          {vendor.qieName}
        </Link>
        <p className="num mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-soft">
          {vendor.nameCurrent ? (
            <>
              <span>Verified since {formatDate(vendor.registeredAt)}</span>
              <span aria-hidden className="hidden sm:inline">
                ·
              </span>
              <span>{trades > 0 ? plural(trades, "co-signed delivery", "co-signed deliveries") : "No deliveries yet"}</span>
              {daysBetween(vendor.registeredAt, now) < NEW_SELLER_DAYS && <span className="chip chip-wait">New seller</span>}
              {openDisputes > 0 && <span className="chip chip-bad">{plural(openDisputes, "open dispute")}</span>}
            </>
          ) : (
            <span className="font-medium text-no-match">Their QIE ID moved. Don&apos;t pay until they re-verify.</span>
          )}
        </p>
      </div>
    </div>
  );
}

function Unusable({ reason }: { reason: string }) {
  return (
    <div className="wrap-narrow py-14 sm:py-20">
      <h1 className="display text-[clamp(1.8rem,5vw,2.6rem)]">This receipt can&apos;t be used</h1>
      <p className="note note-bad mt-5 text-ink">{reason}</p>
      <p className="mt-4 text-ink-soft">Don&apos;t confirm anything from this link.</p>
      <Link href="/" className="btn btn-ghost mt-7">
        Check the seller
      </Link>
    </div>
  );
}
