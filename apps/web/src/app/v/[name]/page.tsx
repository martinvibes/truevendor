import { daysBetween, explorerAddressUrl, formatDate, NEW_SELLER_DAYS, plural } from "@truevendor/core";
import type { Metadata } from "next";
import Link from "next/link";

import { ChannelList } from "@/components/ChannelList";
import { CopyButton } from "@/components/CopyButton";
import { QieLogo } from "@/components/QieLogo";
import { Seal } from "@/components/Seal";
import { Stamp } from "@/components/Stamp";
import { toApiVendor } from "@/lib/api";
import { SITE_NAME } from "@/lib/config";
import { requestOrigin } from "@/server/origin";
import { vendorByName } from "@/server/vendorByName";

import { CheckAgainst } from "./CheckAgainst";
import { PayHere } from "./PayHere";
import { Record } from "./Record";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ name: string }>;
}

/** Sets the page title and the text WhatsApp, Instagram and X show beside the link preview. */
function preview(title: string, description: string, indexable: boolean): Metadata {
  return {
    title,
    description,
    openGraph: { title, description, siteName: SITE_NAME, type: "website" },
    twitter: { title, description },
    ...(indexable ? {} : { robots: { index: false } }),
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { name: segment } = await params;
  const lookup = await vendorByName(segment).catch(() => null);
  // Chain unreachable: fall back to the site-wide preview rather than guess either way.
  if (!lookup) return { robots: { index: false } };

  // Link previews must never make an unregistered or moved name look verified.
  const { name, vendor } = lookup;
  if (!name || !vendor) {
    return preview(
      "Not a verified seller",
      "This link doesn't belong to a verified TrueVendor seller. Don't pay up front.",
      false,
    );
  }
  if (!vendor.nameCurrent) {
    return preview(
      `${vendor.qieName}: don't pay yet`,
      `${vendor.qieName} now points to a different wallet. Don't pay until the seller re-verifies.`,
      false,
    );
  }
  return preview(
    `${vendor.qieName}: verified seller`,
    `Verified pages and payout addresses for ${vendor.qieName} on TrueVendor. Check before you pay.`,
    true,
  );
}

export default async function VendorPage({ params }: Props) {
  const { name: segment } = await params;
  const { name, vendor } = await vendorByName(segment);

  if (!name || !vendor) return <NotVerified name={name} />;

  const origin = await requestOrigin();
  const profile = toApiVendor(vendor, origin);
  const isNew = daysBetween(vendor.registeredAt, Math.floor(Date.now() / 1000)) < NEW_SELLER_DAYS;
  const { trades } = vendor.record;

  return (
    <div className="wrap py-10 sm:py-14">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-x-12 lg:gap-y-8">
        <header className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left lg:col-start-1">
          {vendor.nameCurrent ? <Seal size={104} /> : <Stamp status="unverified" size={104} />}
          <div className="min-w-0">
            <h1
              className={`display text-[clamp(2.1rem,7vw,3.6rem)] leading-[1.02] break-all ${vendor.nameCurrent ? "pressed" : ""}`}
            >
              {vendor.qieName}
            </h1>
            {vendor.nameCurrent ? (
              <p className="num mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 text-ink-soft sm:justify-start">
                <span>Verified seller since {formatDate(vendor.registeredAt)}</span>
                <span aria-hidden className="hidden sm:inline">
                  ·
                </span>
                <span>{trades > 0 ? plural(trades, "co-signed delivery", "co-signed deliveries") : "No deliveries yet"}</span>
                {isNew && <span className="chip chip-wait">New seller</span>}
              </p>
            ) : (
              <p role="alert" className="note note-bad mt-4 text-left text-ink">
                This QIE ID now points to a different wallet. Don&apos;t pay until the seller re-verifies.
              </p>
            )}
          </div>
        </header>

        <aside className="space-y-6 lg:col-start-2 lg:row-span-2 lg:row-start-1" aria-label="Paying this seller">
          <div className="space-y-6 lg:sticky lg:top-24">
            {vendor.nameCurrent && <PayHere payouts={profile.payouts} qieName={vendor.qieName} />}
            <CheckAgainst qieName={vendor.qieName} />
          </div>
        </aside>

        <div className="min-w-0 space-y-6 lg:col-start-1">
          <section className="panel px-4 pt-4 pb-1 sm:px-6 sm:pt-5" aria-labelledby="pages">
            <h2 id="pages" className="display text-lg">
              Verified pages
            </h2>
            <ChannelList channels={profile.channels} className="mt-1" />
          </section>

          <Record address={vendor.address} qieName={vendor.qieName} record={vendor.record} />

          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm">
            <CopyButton value={profile.profileUrl} label="Copy pass link" />
            <a
              href={explorerAddressUrl(vendor.address)}
              className="inline-flex items-center gap-2 text-ink-soft underline decoration-line-strong underline-offset-4 hover:text-ink"
            >
              <QieLogo name="qie" size={16} />
              Seller wallet on QIE explorer
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

function NotVerified({ name }: { name: string | null }) {
  return (
    <div className="wrap-narrow flex flex-col items-center py-16 text-center sm:py-24">
      <Stamp status="unverified" size={148} />
      <h1 className="display mt-7 text-[clamp(1.7rem,5vw,2.4rem)]">Not a verified seller</h1>
      <p className="mt-3 break-words text-ink-soft">
        {name ? (
          <>
            <span className="font-mono text-ink">{name}</span> isn&apos;t registered on TrueVendor. Don&apos;t pay up front.
          </>
        ) : (
          "That isn't a valid QIE ID. Don't pay up front."
        )}
      </p>
      <Link href="/" className="btn btn-ghost mt-7">
        Check a seller
      </Link>
    </div>
  );
}
