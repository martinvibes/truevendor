import type { RegistrySnapshot } from "@truevendor/core";

import { Checker } from "@/components/Checker";
import { deployment } from "@/lib/config";
import { examplesFrom } from "@/lib/examples";
import { getSnapshot } from "@/server/snapshot";

export const dynamic = "force-dynamic";

const STEPS = [
  {
    title: "Sellers prove their pages",
    body: "A seller links their Instagram, TikTok or WhatsApp to their QIE ID by posting a one-time code. A TrueVendor attester confirms it on QIE Mainnet.",
  },
  {
    title: "You check before you pay",
    body: "Paste a handle, link, number or wallet. Copycat pages and look-alike wallets are caught down to the character.",
  },
  {
    title: "Deliveries build a record",
    body: "After each sale, seller and buyer co-sign a receipt on-chain. Nobody can fake a track record alone.",
  },
] as const;

async function loadSnapshot(): Promise<RegistrySnapshot | null> {
  if (!deployment) return null;
  try {
    return await getSnapshot();
  } catch {
    return null;
  }
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; payee?: string | string[] }>;
}) {
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const snapshot = await loadSnapshot();
  const channels = snapshot?.vendors.reduce((n, v) => n + v.bindings.filter((b) => b.active).length, 0) ?? 0;

  return (
    <>
      <section className="pt-10 pb-4 sm:pt-16">
        <h1 className="wide text-4xl font-extrabold text-ink-strong sm:text-5xl">
          Check before
          <br />
          you pay.
        </h1>
        <p className="measure mt-5 text-lg">
          Paste the seller&apos;s Instagram, TikTok or WhatsApp. TrueVendor tells you if it belongs to a verified
          seller, and exactly where they take payment.
        </p>
      </section>

      <section className="pt-6" aria-label="Check a seller">
        {deployment ? (
          <Checker initialQuery={first(params.q)} initialPayee={first(params.payee)} examples={snapshot ? examplesFrom(snapshot) : []} />
        ) : (
          <p className="border-l-4 border-close pl-4">
            This copy of TrueVendor isn&apos;t connected to its contracts yet. Set the deployment addresses in
            <code className="mx-1 font-mono text-sm">.env.local</code>
            and restart.
          </p>
        )}
        {snapshot && (
          <p className="mt-6 text-sm text-thread">
            Live on QIE Mainnet: {snapshot.vendors.length.toLocaleString("en-US")} verified{" "}
            {snapshot.vendors.length === 1 ? "seller" : "sellers"} with {channels.toLocaleString("en-US")} verified{" "}
            {channels === 1 ? "page" : "pages"}.
          </p>
        )}
      </section>

      <section className="mt-20 border-t border-rule pt-10" aria-labelledby="how">
        <h2 id="how" className="wide text-2xl font-bold text-ink-strong">
          How it works
        </h2>
        <ol className="mt-6 grid gap-8 sm:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title}>
              <p className="wide text-3xl font-extrabold text-thread/50" aria-hidden>
                {i + 1}
              </p>
              <h3 className="mt-2 font-bold text-ink-strong">{step.title}</h3>
              <p className="mt-1.5 text-thread">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
