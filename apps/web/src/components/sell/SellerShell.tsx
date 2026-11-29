"use client";

import { shortenAddress } from "@truevendor/core";
import { House, LayoutGrid, LogOut, PackageCheck, ReceiptText, WalletMinimal, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useDisconnect } from "wagmi";

import { Seal } from "@/components/Seal";

import { useSeller } from "./SellerContext";

const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/sell", label: "Home", icon: House },
  { href: "/sell/pages", label: "Pages", icon: LayoutGrid },
  { href: "/sell/receipts", label: "Receipts", icon: ReceiptText },
  { href: "/sell/deliveries", label: "Deliveries", icon: PackageCheck },
  { href: "/sell/payouts", label: "Payouts", icon: WalletMinimal },
];

/** Room for the phone tab bar under the page and the site footer. Mounted only with the shell. */
const TAB_BAR_SPACE = "@media (width < 64rem) { body { padding-bottom: calc(66px + env(safe-area-inset-bottom)); } }";

const BADGE =
  "num grid h-[18px] min-w-[18px] place-items-center rounded-full bg-no-match px-1 text-[0.68rem] font-bold text-bg";
const RAIL_LINK = "flex h-11 items-center gap-3 rounded-[11px] border px-3 text-[0.93rem] font-semibold transition-colors";
const RAIL_ACTIVE = "border-line-strong bg-surface text-ink shadow-[3px_3px_0_var(--hard)]";
const RAIL_IDLE = "border-transparent text-ink-soft hover:bg-surface-2 hover:text-ink";
const ACCOUNT_ROW =
  "mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-sm text-ink-mute lg:hidden";

function isActive(pathname: string, href: string) {
  return href === "/sell" ? pathname === "/sell" : pathname === href || pathname.startsWith(`${href}/`);
}

/** The seller app frame: a left rail on desktop, a bottom tab bar on phones. */
export function SellerShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { address, profile, trades } = useSeller();
  const { disconnect } = useDisconnect();
  const unanswered = trades?.filter((t) => t.dispute === "open" && !t.response).length ?? 0;
  const verified = profile.bindings.some((b) => b.active);

  const badge = (href: string) =>
    href === "/sell/deliveries" && unanswered > 0 ? (
      <span className={BADGE}>
        {unanswered}
        <span className="sr-only"> waiting for your reply</span>
      </span>
    ) : null;

  return (
    <div className="lg:grid lg:grid-cols-[212px_minmax(0,1fr)] lg:gap-12">
      <style>{TAB_BAR_SPACE}</style>

      <aside className="hidden lg:block">
        <div className="sticky top-24 space-y-6">
          <div className="flex items-center gap-3 px-2">
            <Seal size={36} className={verified ? "" : "opacity-35 grayscale"} />
            <div className="min-w-0">
              <p className="display truncate text-[0.98rem]">{profile.qieName || "Seller"}</p>
              <p className="truncate font-mono text-xs text-ink-mute">{shortenAddress(address)}</p>
            </div>
          </div>
          <nav aria-label="Seller">
            <ul className="space-y-1">
              {NAV.map(({ href, label, icon: Icon }) => {
                const active = isActive(pathname, href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={`${RAIL_LINK} ${active ? RAIL_ACTIVE : RAIL_IDLE}`}
                    >
                      <Icon
                        className={`size-[19px] ${active ? "text-gold-3" : ""}`}
                        strokeWidth={active ? 2.2 : 1.9}
                        aria-hidden
                      />
                      <span className="flex-1">{label}</span>
                      {badge(href)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <button
            type="button"
            onClick={() => disconnect()}
            className="flex items-center gap-2 px-3 text-sm text-ink-mute hover:text-ink"
          >
            <LogOut className="size-4" aria-hidden />
            Disconnect
          </button>
        </div>
      </aside>

      <div className="min-w-0">
        {children}
        <div className={ACCOUNT_ROW}>
          <span>
            Connected as <span className="font-mono text-ink-soft">{shortenAddress(address)}</span>
          </span>
          <button
            type="button"
            onClick={() => disconnect()}
            className="underline decoration-line-strong underline-offset-4 hover:text-ink"
          >
            Disconnect
          </button>
        </div>
      </div>

      <nav
        aria-label="Seller"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto grid max-w-xl grid-cols-5">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex h-[66px] flex-col items-center justify-center gap-1 text-[0.7rem] font-semibold ${
                    active ? "text-ink" : "text-ink-mute"
                  }`}
                >
                  <span className="relative">
                    <Icon
                      className={`size-[22px] ${active ? "text-gold-3" : ""}`}
                      strokeWidth={active ? 2.2 : 1.8}
                      aria-hidden
                    />
                    {unanswered > 0 && href === "/sell/deliveries" && (
                      <span className="absolute -top-1 -right-2">{badge(href)}</span>
                    )}
                  </span>
                  {label}
                  {active && <span className="absolute top-0 h-[3px] w-8 rounded-b-full bg-gold" aria-hidden />}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
