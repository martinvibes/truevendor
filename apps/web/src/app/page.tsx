import type { RegistrySnapshot } from "@truevendor/core";
import { ArrowRight, ClipboardPaste, Stamp, WalletMinimal, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { Checker } from "@/components/Checker";
import { deployment } from "@/lib/config";
import { examplesFrom } from "@/lib/examples";
import { getSnapshot } from "@/server/snapshot";

export const dynamic = "force-dynamic";

const STEPS: { Icon: LucideIcon; text: string }[] = [
  { Icon: ClipboardPaste, text: "Paste what they sent" },
  { Icon: Stamp, text: "Read the stamp" },
  { Icon: WalletMinimal, text: "Pay only where it says" },
];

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
  const sellers = snapshot?.vendors.filter((v) => v.nameCurrent).length ?? 0;

  return (
    <>
      <section className="wrap flex flex-col items-center pt-12 pb-14 text-center sm:pt-[84px] sm:pb-20">
        <h1 className="hero-title text-ink">Check before you pay.</h1>
        <p className="mt-4 text-[1.02rem] text-balance text-ink-soft sm:text-[1.12rem]">
          Paste what the seller sent. See whose it really is.
        </p>
        <div className="mt-8 w-full max-w-[720px] sm:mt-9">
          {deployment ? (
            <Checker
              initialQuery={first(params.q)}
              initialPayee={first(params.payee)}
              examples={snapshot ? examplesFrom(snapshot) : []}
            />
          ) : (
            <p className="note text-left text-ink">
              This copy of TrueVendor isn&apos;t connected to its contracts yet. Set the deployment addresses in
              <code className="inline mx-1">.env.local</code>
              and restart.
            </p>
          )}
        </div>
      </section>

      <section className="wrap" aria-label="How it works">
        <div className="mx-auto max-w-[720px] border-t border-line pt-7">
          <ol className="grid gap-3 sm:grid-cols-3 sm:gap-4">
            {STEPS.map(({ Icon, text }, i) => (
              <li key={text} className="flex items-center gap-3 text-[0.9rem] text-ink-soft">
                <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-line bg-surface text-gold-3">
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                <span>
                  <span className="sr-only">Step {i + 1}: </span>
                  {text}
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-[0.85rem]">
            <Link
              href="/sell"
              className="inline-flex items-center gap-1.5 font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-gold-3"
            >
              Selling online? Prove your pages
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
            {snapshot && (
              <p className="num flex items-center gap-2 text-ink-mute">
                <span className="status-dot" aria-hidden="true" />
                Live on QIE Mainnet: {sellers.toLocaleString("en-US")} verified {sellers === 1 ? "seller" : "sellers"}
              </p>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
