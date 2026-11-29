import { detectAddress, type PayoutChain } from "./addresses";
import { parseBankAccount, type BankId } from "./bank";
import { normalizePhone } from "./phone";
import {
  isValidHandle,
  normalizeHandle,
  PLATFORM_INFO,
  PLATFORMS,
  type HandlePlatform,
} from "./platforms";

/** What a buyer pasted, classified. */
export type Identifier =
  | { kind: "handle"; platform: HandlePlatform; handle: string; raw: string }
  /** A bare "@handle" whose platform is unknown: matched against every platform. */
  | { kind: "handle"; platform: null; handle: string; raw: string }
  | { kind: "phone"; e164: string; raw: string }
  | { kind: "address"; chain: PayoutChain; address: string; raw: string }
  | { kind: "qieName"; name: string; raw: string }
  /** A Nigerian bank account (NUBAN), with the bank when the input named one. */
  | { kind: "bankAccount"; nuban: string; bank: BankId | null; raw: string }
  | { kind: "unknown"; raw: string; reason: string };

const QIE_NAME = /^[a-z0-9-]+\.qie$/;

const URL_PATTERNS: ReadonlyArray<{ platform: HandlePlatform; pattern: RegExp }> = [
  { platform: "instagram", pattern: /^(?:www\.)?instagram\.com\/([^/?#]+)/i },
  { platform: "instagram", pattern: /^(?:www\.)?instagr\.am\/([^/?#]+)/i },
  { platform: "tiktok", pattern: /^(?:www\.|m\.)?tiktok\.com\/@([^/?#]+)/i },
  { platform: "x", pattern: /^(?:www\.|mobile\.)?(?:x|twitter)\.com\/([^/?#]+)/i },
  { platform: "facebook", pattern: /^(?:www\.|m\.|web\.)?facebook\.com\/([^/?#]+)/i },
  { platform: "telegram", pattern: /^(?:www\.)?(?:t\.me|telegram\.me)\/([^/?#]+)/i },
];

const WHATSAPP_URL = /^(?:www\.)?(?:wa\.me|api\.whatsapp\.com\/send\?phone=)\/?\+?(\d{7,15})/i;

/** Reserved path segments that are never usernames (e.g. instagram.com/p/<post>). */
const RESERVED_SEGMENTS = new Set(["p", "reel", "reels", "stories", "explore", "share", "watch", "home"]);

/** Prefix forms like "ig:ada.fashion" or "tiktok @ada". */
const PREFIX_ALIASES: Readonly<Record<string, HandlePlatform>> = {
  ig: "instagram",
  insta: "instagram",
  instagram: "instagram",
  tiktok: "tiktok",
  tt: "tiktok",
  x: "x",
  twitter: "x",
  fb: "facebook",
  facebook: "facebook",
  tg: "telegram",
  telegram: "telegram",
};

/**
 * Classifies a pasted identifier: a profile link, a handle, a phone number, a bank account
 * number, a QIE ID or a payout address on QIE/EVM, TRON, Bitcoin or Solana.
 */
export function parseIdentifier(input: string): Identifier {
  const raw = input.trim();
  if (raw.length === 0) return { kind: "unknown", raw, reason: "Nothing to check yet." };
  if (raw.length > 200) return { kind: "unknown", raw, reason: "That is too long to be an identifier." };

  const lower = raw.toLowerCase();
  if (QIE_NAME.test(lower)) return { kind: "qieName", name: lower, raw };

  const address = detectAddress(raw);
  if (address) return { kind: "address", chain: address.chain, address: address.address, raw };

  const typo = addressTypo(raw);
  if (typo) return { kind: "unknown", raw, reason: typo };

  const withoutScheme = raw.replace(/^https?:\/\//i, "");
  const whatsapp = WHATSAPP_URL.exec(withoutScheme);
  if (whatsapp?.[1]) {
    const e164 = normalizePhone(`+${whatsapp[1]}`);
    if (e164) return { kind: "phone", e164, raw };
  }

  for (const { platform, pattern } of URL_PATTERNS) {
    const match = pattern.exec(withoutScheme);
    if (!match?.[1]) continue;
    const handle = normalizeHandle(decodeURIComponent(match[1]));
    if (RESERVED_SEGMENTS.has(handle)) {
      return { kind: "unknown", raw, reason: "That link points to a post, not a profile." };
    }
    return isValidHandle(platform, handle)
      ? { kind: "handle", platform, handle, raw }
      : { kind: "unknown", raw, reason: `That is not a valid ${platform} username.` };
  }

  const prefixed = /^([a-z]+)\s*[:\s]\s*@?([a-z0-9._]+)$/i.exec(raw);
  if (prefixed?.[1] && prefixed[2]) {
    const platform = PREFIX_ALIASES[prefixed[1].toLowerCase()];
    if (platform) {
      const handle = normalizeHandle(prefixed[2]);
      if (isValidHandle(platform, handle)) return { kind: "handle", platform, handle, raw };
    }
  }

  const phone = normalizePhone(raw);
  if (phone) return { kind: "phone", e164: phone, raw };

  const account = parseBankAccount(raw);
  if (account) return { kind: "bankAccount", nuban: account.nuban, bank: account.bank, raw };

  const handle = normalizeHandle(raw);
  if (/^[a-z0-9._]{1,32}$/.test(handle) && /[a-z]/.test(handle)) {
    return { kind: "handle", platform: null, handle, raw };
  }

  return {
    kind: "unknown",
    raw,
    reason: "Paste a username, profile link, phone number, bank account number, .qie name or wallet address.",
  };
}

/**
 * Something shaped like a payout address that fails validation. Truncated or edited
 * addresses are a classic way to misdirect a payment, so say so instead of guessing.
 */
function addressTypo(raw: string): string | null {
  if (/^0x[0-9a-f]+$/i.test(raw)) {
    return `That wallet address has ${raw.length - 2} characters after 0x instead of 40. Copy it again from the chat. Don't pay an address you had to fix by hand.`;
  }
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(raw)) {
    return "That TRON address fails its checksum, so at least one character is wrong. Copy it again from the chat.";
  }
  if (/^bc1[02-9ac-hj-np-z]{8,87}$/i.test(raw)) {
    return "That Bitcoin address fails its checksum, so at least one character is wrong. Copy it again from the chat.";
  }
  return null;
}

/** Platforms a bare handle could belong to. */
export function candidatePlatforms(handle: string): HandlePlatform[] {
  return PLATFORMS.filter((p): p is HandlePlatform => p !== "whatsapp").filter((p) =>
    isValidHandle(p, handle),
  );
}

/**
 * A short, readable form of an identifier that parses back to the same thing, for shareable
 * check links (`instagram.com/ada.fashion`, `@ada.fashion`, `ada.qie`, an address). Phone
 * numbers, bank accounts and unreadable input return `null`: they must never end up in a URL.
 */
export function shareableQuery(identifier: Identifier): string | null {
  switch (identifier.kind) {
    case "handle": {
      const url = identifier.platform && PLATFORM_INFO[identifier.platform].profileUrl?.(identifier.handle);
      return url ? url.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "") : `@${identifier.handle}`;
    }
    case "address":
      return identifier.address;
    case "qieName":
      return identifier.name;
    case "phone":
    case "bankAccount":
    case "unknown":
      return null;
  }
}
