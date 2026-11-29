"use client";

import { QieLogo } from "@/components/QieLogo";
import { ConnectButtons } from "@/components/wallet/WalletGate";

import { EXAMPLE_PASS, PassPreview } from "./PassPreview";

/** What a seller sees before connecting: one promise, one button, and a sample pass. */
export function SellerLanding() {
  return (
    <section className="grid items-center gap-12 py-4 sm:py-10 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-20 lg:py-16">
      <div className="space-y-7">
        <div className="space-y-4">
          <h1 className="hero-title max-w-[13ch]">Let buyers check it&apos;s really you.</h1>
          <p className="max-w-[34rem] text-lg text-ink-soft">Verify your pages once, and every check shows your name.</p>
        </div>
        <div className="max-w-sm">
          <ConnectButtons />
        </div>
        <ul className="flex flex-wrap gap-x-6 gap-y-3 text-[0.92rem] font-medium text-ink-soft">
          <li className="flex items-center gap-2">
            <QieLogo name="qie-wallet" size={24} />
            Works with QIE Wallet
          </li>
          <li className="flex items-center gap-2">
            <QieLogo name="qie-id" size={24} />
            Needs a QIE ID
          </li>
        </ul>
      </div>
      <div className="hidden lg:block">
        <PassPreview example name={EXAMPLE_PASS.name} since={EXAMPLE_PASS.since} pages={EXAMPLE_PASS.pages} />
      </div>
    </section>
  );
}
