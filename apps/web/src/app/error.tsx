"use client";

import Link from "next/link";
import { useEffect } from "react";

import { ui } from "@/lib/ui";

/** Shown when a page can't load, almost always because QIE Mainnet couldn't be reached. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);

  return (
    <section className="space-y-4 pt-10 sm:pt-16">
      <h1 className="wide text-3xl font-extrabold text-ink-strong">Couldn&apos;t check right now</h1>
      <p className="measure text-lg">
        TrueVendor reads every answer live from QIE Mainnet, and the network didn&apos;t respond. Until it does, treat
        the seller as unverified and don&apos;t pay up front.
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" onClick={reset} className={ui.primary}>
          Try again
        </button>
        <Link href="/" className={ui.link}>
          Back to the checker
        </Link>
      </div>
    </section>
  );
}
