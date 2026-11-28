import Link from "next/link";

import { LogoMark } from "./Logo";

const NAV = [
  { href: "/sell", label: "For sellers" },
  { href: "/developers", label: "API" },
] as const;

export function SiteHeader() {
  return (
    <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
      <Link href="/" className="flex items-center gap-2 text-ink-strong" aria-label="TrueVendor home">
        <LogoMark />
        <span className="wide text-lg font-extrabold">TrueVendor</span>
      </Link>
      <nav aria-label="Main">
        <ul className="flex items-center gap-5 text-sm font-medium">
          {NAV.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="text-thread underline-offset-4 hover:text-ink hover:underline">
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
