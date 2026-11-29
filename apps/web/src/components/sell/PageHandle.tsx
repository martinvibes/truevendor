import { bioCode, type Platform } from "@truevendor/core";
import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import type { Address, Hex } from "viem";

import { BrandIcon } from "@/components/BrandIcon";
import { deployment } from "@/lib/config";

/** The dashed gold slot a bio code sits in. */
export const CODE_SLOT = "rounded-[14px] border-[1.5px] border-dashed border-gold-3 bg-surface-2";

/** The bio code for a page, or "" until the contracts are configured. */
export function bioCodeFor(vendor: Address, platform: Platform, subject: Hex): string {
  return deployment ? bioCode({ chainId: deployment.chainId, registry: deployment.registry, vendor, platform, subject }) : "";
}

/** "@ada.fashion" for a username, the masked number for WhatsApp. */
export function handleText(platform: Platform, display: string): string {
  return platform === "whatsapp" ? display : `@${display}`;
}

/** A page as sellers and buyers see it everywhere: the platform's mark, then the handle in mono. */
export function PageHandle({
  platform,
  display,
  size = 18,
  className = "",
}: {
  platform: Platform;
  display: string;
  size?: number;
  className?: string;
}) {
  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className}`}>
      <BrandIcon name={platform} size={size} label />
      <span className="truncate font-mono">{handleText(platform, display)}</span>
    </span>
  );
}

/** The heading row every seller screen starts with. */
export function ScreenHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <h1 className="display text-[1.6rem] leading-tight sm:text-[1.9rem]">{title}</h1>
      {children}
    </header>
  );
}

const CHEVRON = "pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-ink-mute";

/** The chevron a native select loses to `appearance-none`. Place it in a `relative` box beside the select. */
export function SelectChevron() {
  return <ChevronDown className={CHEVRON} aria-hidden />;
}
