import { daysBetween, formatDate, parseIdentifier, shortenAddress, type PayoutChain } from "@truevendor/core";
import { AtSign, Landmark } from "lucide-react";

import type { ApiVerdict } from "@/lib/api";
import { charactersApart } from "@/lib/diff";

import { BrandIcon, type BrandName } from "../BrandIcon";
import { QieLogo } from "../QieLogo";
import { matchedAccount } from "./bank";
import { Masked } from "./Masked";
import { NETWORK_LABEL, NetworkMark } from "./networks";

type Chip =
  | { kind: "brand"; name: BrandName; label: string }
  | { kind: "network"; chain: PayoutChain }
  | { kind: "qie-id" }
  | { kind: "handle" }
  | { kind: "bank" };

/** The meta row over a verdict: where it was checked, what was checked (in mono), and one quiet fact. */
export function Subject({ verdict, query, className = "" }: { verdict: ApiVerdict; query: string; className?: string }) {
  const subject = describe(verdict, query);
  if (!subject) return null;
  return (
    <div
      className={`flex min-w-0 flex-col items-start gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2.5 ${className}`}
    >
      <ChipView chip={subject.chip} />
      <span className="min-w-0 font-mono text-[0.9rem] break-all text-ink-soft">
        {subject.chip.kind === "bank" ? <Masked text={subject.text} /> : subject.text}
      </span>
      {subject.fact && (
        <span className="num text-[0.82rem] text-ink-mute">
          <span className="max-sm:hidden">· </span>
          {subject.fact}
        </span>
      )}
    </div>
  );
}

function ChipView({ chip }: { chip: Chip }) {
  switch (chip.kind) {
    case "brand":
      return (
        <span className="chip">
          <BrandIcon name={chip.name} size={14} />
          {chip.label}
        </span>
      );
    case "network":
      return (
        <span className="chip">
          <NetworkMark chain={chip.chain} size={14} />
          {NETWORK_LABEL[chip.chain]}
        </span>
      );
    case "qie-id":
      return (
        <span className="chip">
          <QieLogo name="qie-id" size={14} />
          QIE ID
        </span>
      );
    case "handle":
      return (
        <span className="chip">
          <AtSign className="size-3.5" aria-hidden />
          Any platform
        </span>
      );
    case "bank":
      return (
        <span className="chip">
          <Landmark className="size-3.5" aria-hidden />
          Bank account
        </span>
      );
  }
}

const PLATFORM_BRAND: Record<string, { name: BrandName; label: string }> = {
  instagram: { name: "instagram", label: "Instagram" },
  tiktok: { name: "tiktok", label: "TikTok" },
  x: { name: "x", label: "X" },
  facebook: { name: "facebook", label: "Facebook" },
  telegram: { name: "telegram", label: "Telegram" },
  whatsapp: { name: "whatsapp", label: "WhatsApp" },
};

function describe(verdict: ApiVerdict, query: string): { chip: Chip; text: string; fact: string | null } | null {
  const { input, vendor } = verdict;
  const id = parseIdentifier(query);
  const top = verdict.suggestions[0];

  switch (input.kind) {
    case "handle": {
      const handle = input.value ?? "";
      const channel = vendor?.channels.find((c) => c.handle === handle && c.platform !== "whatsapp");
      const platform = (id.kind === "handle" && id.platform) || channel?.platform || top?.platform || null;
      const brand = platform ? PLATFORM_BRAND[platform] : undefined;
      let fact: string | null = null;
      if (verdict.status === "match" && channel) fact = verifiedOn(channel.verifiedAt, verdict.checkedAt);
      if (verdict.status === "close_match" && top) fact = apart(handle, top.value);
      return { chip: brand ? { kind: "brand", ...brand } : { kind: "handle" }, text: `@${handle}`, fact };
    }
    case "phone": {
      const channel = vendor?.channels.find((c) => c.platform === "whatsapp");
      const fact = verdict.status === "match" && channel ? verifiedOn(channel.verifiedAt, verdict.checkedAt) : null;
      // The API masks the number; never show what the buyer typed.
      return { chip: { kind: "brand", ...PLATFORM_BRAND.whatsapp! }, text: input.label.replace(/^WhatsApp\s*/, ""), fact };
    }
    case "address": {
      const chain = id.kind === "address" ? id.chain : (top?.chain ?? "evm");
      const fact =
        verdict.status === "match" && vendor
          ? verdict.matchedBy === "wallet"
            ? "their registered wallet"
            : `on ${vendor.qieName}'s QIE ID`
          : verdict.status === "close_match"
            ? "same start and end"
            : null;
      return { chip: { kind: "network", chain }, text: shortenAddress(input.value ?? ""), fact };
    }
    case "qieName": {
      const fact =
        verdict.status === "match" && vendor
          ? `registered ${formatDate(vendor.registeredAt)}`
          : verdict.status === "close_match" && top
            ? apart(input.value ?? "", top.value)
            : null;
      return { chip: { kind: "qie-id" }, text: input.value ?? input.label, fact };
    }
    case "bankAccount": {
      // The API masks the number ("GTBank ····6789"); never show what the buyer typed.
      const account = matchedAccount(verdict);
      const fact = verdict.status === "match" && account ? `added ${formatDate(account.addedAt)}` : null;
      // The chip already says "Bank account"; keep a bank's name when one was given.
      const text = (account?.display ?? input.label).replace(/^Bank account\s*/, "");
      return { chip: { kind: "bank" }, text, fact };
    }
    case "unknown":
      return null;
  }
}

function verifiedOn(at: number, now: number): string {
  return daysBetween(at, now) === 0 ? "verified today" : `verified ${formatDate(at)}`;
}

function apart(sent: string, genuine: string): string {
  const n = charactersApart(sent, genuine);
  return n === 1 ? "1 character off" : `${n} characters off`;
}
