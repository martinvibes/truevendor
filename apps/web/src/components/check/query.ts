import { couldBeMobileNumber, parseIdentifier, shareableQuery } from "@truevendor/core";

/**
 * What the buyer says they are pasting. It decides how a bare handle is read (Instagram by
 * default); a pasted link, number, address or .qie name always wins.
 */
export type Mode = "instagram" | "tiktok" | "whatsapp" | "account";

export const MODES: readonly Mode[] = ["instagram", "tiktok", "whatsapp", "account"];

export const MODE_INFO: Readonly<
  Record<Mode, { label: string; placeholder: string; inputMode: "text" | "tel"; hint?: string }>
> = {
  instagram: { label: "Instagram", placeholder: "Instagram link or @handle", inputMode: "text" },
  tiktok: { label: "TikTok", placeholder: "TikTok link or @handle", inputMode: "text" },
  whatsapp: {
    label: "WhatsApp",
    placeholder: "Their WhatsApp number",
    inputMode: "tel",
    hint: "Numbers are matched privately and never stored.",
  },
  account: {
    label: "Account",
    placeholder: "Account number and bank, or wallet",
    inputMode: "text",
    hint: "Like 0123456789 GTBank. Account numbers are matched privately and never stored.",
  },
};

/**
 * The query sent to the check API. When the input is a bare handle, the seg names the platform
 * by sending its profile link form, so `anish.styles` on TikTok is checked on TikTok only.
 */
export function explicitQuery(raw: string, mode: Mode): string {
  const text = raw.trim();
  const id = parseIdentifier(text);
  if (id.kind === "handle" && id.platform === null) {
    if (mode === "instagram") return `instagram.com/${id.handle}`;
    if (mode === "tiktok") return `tiktok.com/@${id.handle}`;
  }
  // A Nigerian mobile typed without its leading 0 (803 123 4567) is a WhatsApp number here.
  const digits = text.replace(/[\s()-]/g, "");
  if (mode === "whatsapp" && /^[789]\d{9}$/.test(digits)) return `0${digits}`;
  return text;
}

/**
 * The seg a pasted value clearly belongs to, so the control shows how it will be read. Null keeps
 * the current seg.
 */
export function detectedMode(raw: string, current: Mode): Mode | null {
  const id = parseIdentifier(raw);
  switch (id.kind) {
    case "handle":
      return id.platform === "instagram" || id.platform === "tiktok" ? id.platform : null;
    case "phone":
      return "whatsapp";
    case "address":
      return "account";
    case "bankAccount":
      // Ten digits can be a mobile number without its 0; in WhatsApp it stays a number (see explicitQuery).
      return current === "whatsapp" && !id.bank && couldBeMobileNumber(id.nuban) ? null : "account";
    default:
      // A wallet address cut short is still an address.
      return /^0x/i.test(raw.trim()) ? "account" : null;
  }
}

/** False when no seg describes the field: a .qie name, or a link to another platform. */
export function segApplies(raw: string): boolean {
  const id = parseIdentifier(raw);
  if (id.kind === "qieName") return false;
  return !(id.kind === "handle" && id.platform !== null && id.platform !== "instagram" && id.platform !== "tiktok");
}

/** Splits a shared `?q=` back into the seg and a friendly field value (`instagram.com/x` → Instagram, `@x`). */
export function fromShared(q: string): { mode: Mode; text: string } {
  const id = parseIdentifier(q);
  if (id.kind === "handle" && (id.platform === "instagram" || id.platform === "tiktok")) {
    return { mode: id.platform, text: `@${id.handle}` };
  }
  if (id.kind === "address") return { mode: "account", text: id.address };
  if (id.kind === "phone") return { mode: "whatsapp", text: q };
  return { mode: detectedMode(q, "instagram") ?? "instagram", text: q };
}

function shareablePart(value: string): string | null {
  const id = parseIdentifier(value);
  const out = shareableQuery(id);
  if (!out) return null;
  // Belt and braces: outside an address, a run of 7+ digits could be a phone or account number.
  if (id.kind !== "address" && /\d{7,}/.test(out)) return null;
  return out;
}

/**
 * The page URL for a check, so it can be shared. Phone numbers and anything unreadable never go
 * into it (or into server logs and browser history): such a check leaves the URL at `/`.
 */
export function checkUrl(q: string, payee = ""): string {
  const query = shareablePart(q);
  if (!query) return "/";
  const params = new URLSearchParams({ q: query });
  const account = payee ? shareablePart(payee) : null;
  if (account) params.set("payee", account);
  return `/?${params}`;
}
