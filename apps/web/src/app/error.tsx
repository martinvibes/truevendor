"use client";

import Link from "next/link";
import { useEffect } from "react";

import { Stamp } from "@/components/Stamp";
import { ui } from "@/lib/ui";

/** Shown when a page can't load, almost always because QIE Mainnet couldn't be reached. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);

  return (
    <div className="wrap-narrow flex flex-col items-center py-16 text-center sm:py-24">
      <Stamp status="unverified" size={132} />
      <h1 className="display mt-8 text-[clamp(1.8rem,5.5vw,2.6rem)] leading-[1.06]">Couldn&apos;t check right now</h1>
      <p className="mt-3 max-w-md text-ink-soft">QIE Mainnet didn&apos;t answer. Until it does, don&apos;t pay up front.</p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={reset} className={ui.primary}>
          Try again
        </button>
        <Link href="/" className={ui.secondary}>
          Back to the check
        </Link>
      </div>
    </div>
  );
}
