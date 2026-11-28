import { explorerAddressUrl } from "@truevendor/core";
import Link from "next/link";

import { deployment } from "@/lib/config";

export function SiteFooter() {
  return (
    <footer className="mx-auto mt-24 w-full max-w-3xl border-t border-rule px-4 py-8 text-sm text-thread sm:px-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:justify-between">
        <p className="measure">
          TrueVendor reads every answer live from QIE Mainnet. It tells you who controls an account,
          never whether a person is honest. Pay with care.
        </p>
        <ul className="flex shrink-0 flex-col gap-1.5">
          {deployment && (
            <li>
              <a className="underline underline-offset-4 hover:text-ink" href={explorerAddressUrl(deployment.registry)}>
                Registry contract
              </a>
            </li>
          )}
          <li>
            <Link className="underline underline-offset-4 hover:text-ink" href="/attest">
              Attester console
            </Link>
          </li>
          <li>
            <a className="underline underline-offset-4 hover:text-ink" href="https://github.com/martinvibes/truevendor">
              Source code
            </a>
          </li>
        </ul>
      </div>
    </footer>
  );
}
