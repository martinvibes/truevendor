"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { LogoMark } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";

const NAV = [
  { href: "/", label: "Check" },
  { href: "/sell", label: "For sellers" },
  { href: "/developers", label: "API" },
] as const;

function isCurrent(pathname: string, href: string) {
  return href === "/" ? pathname === "/" || pathname.startsWith("/check") : pathname.startsWith(href);
}

export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="site-header">
      <div className="wrap flex items-center justify-between gap-3 py-3.5">
        <Link href="/" className="wordmark shrink-0" aria-label="TrueVendor home">
          <LogoMark />
          <span>TrueVendor</span>
        </Link>
        <nav className="flex min-w-0 items-center gap-0.5 sm:gap-1" aria-label="Main">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-link ${item.href === "/" ? "hidden sm:inline-flex" : ""}`}
              aria-current={isCurrent(pathname, item.href) ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
