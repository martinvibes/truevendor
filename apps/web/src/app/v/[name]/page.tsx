import { explorerAddressUrl, vendorSignals } from "@truevendor/core";
import type { Metadata } from "next";
import Link from "next/link";

import { ChannelList } from "@/components/ChannelList";
import { CopyButton } from "@/components/CopyButton";
import { PayoutList } from "@/components/PayoutList";
import { SignalList } from "@/components/SignalList";
import { toApiVendor } from "@/lib/api";
import { SITE_NAME } from "@/lib/config";
import { requestOrigin } from "@/server/origin";
import { vendorByName } from "@/server/vendorByName";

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

  if (!name || !vendor) {
    return (
      <section className="pt-10 sm:pt-16">
        <p className="wide text-3xl font-extrabold text-ink-strong">Not a verified seller</p>
        <p className="measure mt-4 text-lg">
          {name ? `${name} hasn't registered on TrueVendor.` : "That isn't a valid QIE ID."} If someone sent you this
          link as proof, treat it as unverified and don&apos;t pay up front.
        </p>
        <Link href="/" className="mt-6 inline-block font-semibold underline underline-offset-4">
          Check a seller
        </Link>
      </section>
    );
  }

  const origin = await requestOrigin();
  const profile = toApiVendor(vendor, origin);
  const signals = vendorSignals(vendor, Math.floor(Date.now() / 1000));

  return (
    <article className="space-y-12 pt-10 sm:pt-16">
      <header>
        <p className="text-thread">Verified seller on TrueVendor</p>
        <h1 className="wide mt-1 text-3xl font-extrabold break-all text-ink-strong sm:text-4xl">{vendor.qieName}</h1>
        {!vendor.nameCurrent && (
          <p role="alert" className="mt-6 -mx-4 bg-no-match px-4 py-4 font-semibold text-on-no-match sm:mx-0 sm:rounded-xl">
            This QIE ID now points to a different wallet. Don&apos;t pay until the seller re-verifies.
          </p>
        )}
      </header>

      {vendor.nameCurrent && (
        <section className="space-y-3" aria-labelledby="pay">
          <h2 id="pay" className="wide text-xl font-bold text-ink-strong">
            Pay only here
          </h2>
          <PayoutList payouts={profile.payouts} qieName={vendor.qieName} />
          <p className="text-sm text-thread">
            Read live from {vendor.qieName}&apos;s QIE ID. Only the owner of the name can change these.
          </p>
        </section>
      )}

      <section className="space-y-3" aria-labelledby="pages">
        <h2 id="pages" className="wide text-xl font-bold text-ink-strong">
          Verified pages
        </h2>
        <ChannelList channels={profile.channels} />
      </section>

      <section className="space-y-3" aria-labelledby="record">
        <h2 id="record" className="wide text-xl font-bold text-ink-strong">
          What we know
        </h2>
        <SignalList signals={signals} />
      </section>

      <section className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-rule pt-6 text-sm">
        <CopyButton value={profile.profileUrl} label="Copy profile link" />
        <a href={explorerAddressUrl(vendor.address)} className="text-thread underline underline-offset-4 hover:text-ink">
          Seller wallet on QIE explorer
        </a>
      </section>
    </article>
  );
}
