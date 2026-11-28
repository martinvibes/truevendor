import { explorerAddressUrl, normalizeQieName, vendorSignals, type VendorProfile } from "@truevendor/core";
import type { Metadata } from "next";
import Link from "next/link";

import { ChannelList } from "@/components/ChannelList";
import { CopyButton } from "@/components/CopyButton";
import { PayoutList } from "@/components/PayoutList";
import { SignalList } from "@/components/SignalList";
import { toApiVendor } from "@/lib/api";
import { getReader } from "@/server/chain";
import { requestOrigin } from "@/server/origin";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ name: string }>;
}

async function load(rawName: string): Promise<{ name: string | null; vendor: VendorProfile | null }> {
  const name = normalizeQieName(decodeURIComponent(rawName));
  if (!name) return { name: null, vendor: null };
  const reader = getReader();
  const address = await reader.vendorOfName(name);
  return { name, vendor: address ? await reader.loadVendor(address) : null };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { name } = await params;
  const qieName = normalizeQieName(decodeURIComponent(name)) ?? "Seller";
  return { title: qieName, description: `Verified pages and payout addresses for ${qieName} on TrueVendor.` };
}

export default async function VendorPage({ params }: Props) {
  const { name: raw } = await params;
  const { name, vendor } = await load(raw);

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
