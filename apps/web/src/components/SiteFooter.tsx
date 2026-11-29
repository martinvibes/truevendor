import { explorerAddressUrl } from "@truevendor/core";
import Link from "next/link";

import { deployment, SOURCE_URL } from "@/lib/config";

import { LiveBlock } from "./LiveBlock";
import { QieLogo, type QieProduct } from "./QieLogo";

const BUILT_ON: { name: QieProduct; label: string }[] = [
  { name: "qie", label: "QIE Mainnet" },
  { name: "qie-id", label: "QIE ID" },
  { name: "qie-wallet", label: "QIE Wallet" },
  { name: "qiedex", label: "QIEDEX" },
  { name: "qusdc", label: "QUSDC" },
];

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="wrap flex flex-col gap-5 py-8 text-sm text-ink-mute">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <p className="flex items-center gap-2">
            <span className="status-dot" aria-hidden="true" />
            Every verdict is read live from QIE Mainnet. Nothing here is self-reported.
          </p>
          <LiveBlock />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-2" aria-label="Built on">
            {BUILT_ON.map((p) => (
              <li key={p.name} className="flex items-center gap-1.5 text-ink-soft">
                <QieLogo name={p.name} size={18} />
                {p.label}
              </li>
            ))}
          </ul>
          <ul className="flex flex-wrap gap-x-4 gap-y-2">
            {deployment && (
              <li>
                <a className="hover:text-ink" href={explorerAddressUrl(deployment.registry)}>
                  Registry contract
                </a>
              </li>
            )}
            <li>
              <Link className="hover:text-ink" href="/attest">
                Attester console
              </Link>
            </li>
            <li>
              <a className="hover:text-ink" href={SOURCE_URL}>
                Source
              </a>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
