/**
 * Nigerian bank accounts (NUBAN, 10 digits) for payee checks. Sellers publish the accounts they
 * take payment into themselves; no attester checks them. Account numbers never touch the chain:
 * the registry stores a keyed commitment (see `server.ts`) plus the masked label made here.
 */

interface BankInfo {
  /** Short name buyers recognise, used in masked labels ("GTBank ····6789"). */
  name: string;
  aliases: readonly string[];
}

/** Banks and wallets buyers commonly pay into, keyed by a stable id. */
export const NIGERIAN_BANKS = {
  access: { name: "Access Bank", aliases: ["access", "diamond", "access diamond"] },
  citibank: { name: "Citibank", aliases: ["citi", "citibank"] },
  ecobank: { name: "Ecobank", aliases: ["ecobank", "eco"] },
  fcmb: { name: "FCMB", aliases: ["fcmb", "first city monument"] },
  fidelity: { name: "Fidelity Bank", aliases: ["fidelity"] },
  firstbank: { name: "First Bank", aliases: ["first", "firstbank", "fbn", "first bank of nigeria"] },
  globus: { name: "Globus Bank", aliases: ["globus"] },
  gtbank: { name: "GTBank", aliases: ["gtbank", "gtb", "gtco", "gt", "guaranty trust"] },
  jaiz: { name: "Jaiz Bank", aliases: ["jaiz"] },
  keystone: { name: "Keystone Bank", aliases: ["keystone"] },
  kuda: { name: "Kuda", aliases: ["kuda"] },
  lotus: { name: "Lotus Bank", aliases: ["lotus"] },
  moniepoint: { name: "Moniepoint", aliases: ["moniepoint", "monie point", "teamapt"] },
  opay: { name: "OPay", aliases: ["opay", "o pay", "paycom"] },
  optimus: { name: "Optimus Bank", aliases: ["optimus"] },
  paga: { name: "Paga", aliases: ["paga"] },
  palmpay: { name: "PalmPay", aliases: ["palmpay", "palm pay"] },
  parallex: { name: "Parallex Bank", aliases: ["parallex"] },
  polaris: { name: "Polaris Bank", aliases: ["polaris", "skye"] },
  premiumtrust: { name: "PremiumTrust Bank", aliases: ["premiumtrust", "premium trust"] },
  providus: { name: "Providus Bank", aliases: ["providus"] },
  signature: { name: "Signature Bank", aliases: ["signature"] },
  stanbic: { name: "Stanbic IBTC", aliases: ["stanbic", "stanbic ibtc", "ibtc"] },
  standardchartered: { name: "Standard Chartered", aliases: ["standard chartered", "stanchart", "scb"] },
  sterling: { name: "Sterling Bank", aliases: ["sterling"] },
  suntrust: { name: "SunTrust Bank", aliases: ["suntrust", "sun trust"] },
  taj: { name: "TAJBank", aliases: ["taj", "tajbank"] },
  titan: { name: "Titan Trust Bank", aliases: ["titan", "titan trust"] },
  uba: { name: "UBA", aliases: ["uba", "united bank for africa"] },
  union: { name: "Union Bank", aliases: ["union"] },
  unity: { name: "Unity Bank", aliases: ["unity"] },
  vfd: { name: "VFD Microfinance Bank", aliases: ["vfd", "vbank", "v bank"] },
  wema: { name: "Wema Bank", aliases: ["wema", "alat", "alat by wema"] },
  zenith: { name: "Zenith Bank", aliases: ["zenith"] },
} as const satisfies Record<string, BankInfo>;
export type BankId = keyof typeof NIGERIAN_BANKS;

const SUFFIXES = ["plc", "limited", "ltd", "nigeria", "ng", "microfinancebank", "microfinance", "mfb", "bank"];

/** "Zenith Bank PLC" → "zenith"; "GT Bank" → "gt". */
function normalizeBankName(value: string): string {
  let name = value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  for (let changed = true; changed; ) {
    changed = false;
    for (const suffix of SUFFIXES) {
      if (name.length > suffix.length && name.endsWith(suffix)) {
        name = name.slice(0, -suffix.length);
        changed = true;
      }
    }
  }
  return name;
}

const ALIASES: ReadonlyMap<string, BankId> = new Map(
  (Object.entries(NIGERIAN_BANKS) as [BankId, BankInfo][]).flatMap(([id, bank]) =>
    [bank.name, ...bank.aliases].map((alias) => [normalizeBankName(alias), id] as const),
  ),
);

/** Recognises a bank by name or common nickname ("GTB", "Zenith Bank PLC", "Opay"). */
export function parseBank(value: string): BankId | null {
  return ALIASES.get(normalizeBankName(value)) ?? null;
}

export function bankName(bank: BankId): string {
  return NIGERIAN_BANKS[bank].name;
}

export interface BankAccount {
  /** The 10-digit NUBAN. */
  nuban: string;
  /** The bank, when the input named one we recognise. */
  bank: BankId | null;
}

/** Filler around an account number: "Acct no:", "A/C", "account number", "-". */
const FILLER = /\b(?:a\/c|acct|acc|account|accounts|no|number|num|nuban|details|is|my)\b|[:,;|()#.–—-]/gi;

/**
 * Reads a Nigerian bank account: exactly 10 digits (spaces or dashes allowed), optionally with
 * the bank's name before or after ("0123456789 GTBank", "Zenith: 012 345 6789"). An 11-digit
 * number starting with 0, or anything starting with +, is a phone number, not this.
 */
export function parseBankAccount(raw: string): BankAccount | null {
  const text = raw.trim();
  if (text.startsWith("+") || text.includes("@") || text.length > 80) return null;
  const digits = text.replace(/\D/g, "");
  if (digits.length !== 10) return null;
  // The digits must stand alone (not part of a handle like "ada0123456789").
  const number = /(?:^|[^\p{L}\d])(\d(?:[ -]?\d){9})(?=$|[^\p{L}\d])/u.exec(text);
  if (!number?.[1]) return null;

  const rest = (text.slice(0, number.index) + " " + text.slice(number.index + number[0].length))
    .replace(FILLER, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { nuban: digits, bank: rest ? findBank(rest) : null };
}

/** The bank named anywhere in `text` (an account name may sit beside it). */
function findBank(text: string): BankId | null {
  const words = text.split(" ");
  for (let size = Math.min(4, words.length); size >= 1; size--) {
    for (let start = 0; start + size <= words.length; start++) {
      const bank = parseBank(words.slice(start, start + size).join(" "));
      if (bank) return bank;
    }
  }
  return null;
}

/** "GTBank ····6789", or "Bank account ····6789" without a bank. Safe to publish (≤ 48 bytes). */
export function maskBankAccount(nuban: string, bank: BankId | null): string {
  return `${bank ? bankName(bank) : "Bank account"} ····${nuban.slice(-4)}`;
}

/** The bank and last four digits in a published label, e.g. "GTBank ····6789". */
export function parseBankDisplay(display: string): { bank: BankId | null; last4: string | null } {
  const match = /^(.*?)\s*[·•*.]{2,}\s*(\d{4})$/u.exec(display.trim());
  if (!match) return { bank: parseBank(display), last4: null };
  return { bank: match[1] ? parseBank(match[1]) : null, last4: match[2] ?? null };
}

/**
 * Nigerian mobile numbers without their leading 0 are also 10 digits (and are many fintech
 * account numbers), so a check can say how to try it as a phone number instead.
 */
export function couldBeMobileNumber(nuban: string): boolean {
  return /^(?:70|80|81|90|91)\d{8}$/.test(nuban);
}
