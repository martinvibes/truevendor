import { base64urlnopad } from "@scure/base";
import {
  bytesToString,
  encodeAbiParameters,
  hexToString,
  isAddress,
  isHex,
  keccak256,
  stringToBytes,
  stringToHex,
  type Address,
  type Hex,
} from "viem";

import { QUSDC_DECIMALS } from "./contracts";

/**
 * Co-signed delivery receipts (EIP-712), mirroring `TradeLog.sol`.
 *
 * Flow: after delivery the seller enters the buyer's QIE ID or wallet, signs a receipt and
 * shares a link. The buyer opens it, checks the details, co-signs, and the receipt is
 * recorded on QIE Mainnet with the gas sponsored. Neither side can fake a trade alone.
 */

export const RECEIPT_TYPES = {
  Receipt: [
    { name: "vendor", type: "address" },
    { name: "buyer", type: "address" },
    { name: "orderHash", type: "bytes32" },
    { name: "amount", type: "uint128" },
    { name: "currency", type: "bytes8" },
    { name: "deadline", type: "uint64" },
  ],
} as const;

// A type alias (not an interface) so it satisfies viem's typed-data `Record<string, unknown>`.
export type Receipt = {
  vendor: Address;
  buyer: Address;
  orderHash: Hex;
  /** Minor units of `currency`: hundredths, or 6-decimal token units for QUSDC (see `currencyDecimals`). */
  amount: bigint;
  /** ASCII currency code, right-padded to 8 bytes. */
  currency: Hex;
  /** Unix seconds after which the receipt can no longer be recorded. */
  deadline: bigint;
};

export const CURRENCIES = {
  NGN: { symbol: "₦", name: "Nigerian naira" },
  GHS: { symbol: "GH₵", name: "Ghanaian cedi" },
  KES: { symbol: "KSh", name: "Kenyan shilling" },
  ZAR: { symbol: "R", name: "South African rand" },
  USD: { symbol: "$", name: "US dollar" },
  USDT: { symbol: "USDT ", name: "Tether USD" },
  USDC: { symbol: "USDC ", name: "USD Coin" },
} as const;
export type CurrencyCode = keyof typeof CURRENCIES;

/**
 * The currency ProtectedPay escrows and settles in. A protected receipt's `amount` is in QUSDC's
 * 6-decimal units, so it is kept out of `CURRENCIES` (whose amounts are hundredths): parse it
 * with `parseAmount(input, QUSDC_DECIMALS)`.
 */
export const PROTECTED_CURRENCY = "QUSDC";

/** Decimal places of a receipt currency's minor unit: 6 for QUSDC, 2 (hundredths) for the rest. */
export function currencyDecimals(currency: string): number {
  return currency === PROTECTED_CURRENCY ? QUSDC_DECIMALS : 2;
}

const MAX_UINT128 = (1n << 128n) - 1n;
export const MAX_DESCRIPTION_LENGTH = 140;
const ORDER_TAG = stringToHex("truevendor:order:v1", { size: 32 });

export function receiptDomain(chainId: number, tradeLog: Address) {
  return { name: "TrueVendor TradeLog", version: "1", chainId, verifyingContract: tradeLog } as const;
}

/** Typed data for viem's `signTypedData` / `verifyTypedData` / `hashTypedData`. */
export function receiptTypedData(chainId: number, tradeLog: Address, receipt: Receipt) {
  return {
    domain: receiptDomain(chainId, tradeLog),
    types: RECEIPT_TYPES,
    primaryType: "Receipt",
    message: receipt,
  } as const;
}

export function encodeCurrency(code: string): Hex {
  if (!/^[A-Z]{3,8}$/.test(code)) throw new Error(`Invalid currency code "${code}"`);
  return stringToHex(code, { size: 8 });
}

/** The currency code, or "" when undisclosed (all zero bytes). */
export function decodeCurrency(value: Hex): string {
  return hexToString(value, { size: 8 }).replace(/\0+$/, "");
}

/**
 * Commits to what was sold without putting it on-chain. The salt stops anyone guessing the
 * description from the hash; both travel in the receipt link so the buyer can check them.
 */
export function orderHash(description: string, salt: Hex): Hex {
  return keccak256(
    encodeAbiParameters([{ type: "bytes32" }, { type: "string" }, { type: "bytes32" }], [
      ORDER_TAG,
      description,
      salt,
    ]),
  );
}

/**
 * Parses "25,000" or "25000.50" into minor units with `decimals` places (2 = hundredths; pass
 * `QUSDC_DECIMALS` for a protected receipt). Returns `null` for anything else.
 */
export function parseAmount(value: string, decimals = 2): bigint | null {
  const cleaned = value.replace(/[,\s_]/g, "");
  const match = /^(\d{1,30})(?:\.(\d+))?$/.exec(cleaned);
  if (!match) return null;
  const fraction = match[2] ?? "";
  if (fraction.length > decimals) return null;
  const minor = BigInt(match[1]!) * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, "0") || "0");
  return minor > 0n && minor <= MAX_UINT128 ? minor : null;
}

/** `₦25,000`, `₦25,000.50` or `QUSDC 12.345`, using the currency's decimals (`currencyDecimals`). */
export function formatAmount(amount: bigint, currency: string): string {
  const decimals = currencyDecimals(currency);
  const unit = 10n ** BigInt(decimals);
  const whole = amount / unit;
  const fraction = amount % unit;
  const symbol = CURRENCIES[currency as CurrencyCode]?.symbol ?? `${currency} `;
  const wholeText = whole.toLocaleString("en-US");
  if (fraction === 0n) return `${symbol}${wholeText}`;
  // Show at least two places (25.50), and more only when they carry value (12.345).
  const digits = fraction.toString().padStart(decimals, "0").replace(/0+$/, "").padEnd(2, "0");
  return `${symbol}${wholeText}.${digits}`;
}

// =========================================================================================
// Shareable receipt links
// =========================================================================================

/** Everything the buyer needs to review and co-sign, carried in the link itself. */
export interface ReceiptOffer {
  chainId: number;
  tradeLog: Address;
  receipt: Receipt;
  description: string;
  salt: Hex;
  vendorSignature: Hex;
  /**
   * Set when the seller asks to be paid through ProtectedPay: the buyer funds this escrow with
   * the same signed receipt (currency QUSDC) and confirms delivery to release it. Absent for a
   * plain delivery receipt, which is recorded straight to TradeLog.
   */
  protectedPay?: Address;
}

/** v1: plain receipt (12 fields). v2: v1 plus the ProtectedPay address (13 fields). */
const OFFER_VERSION = 1;
const PROTECTED_OFFER_VERSION = 2;

export class InvalidReceiptLinkError extends Error {
  constructor(reason: string) {
    super(`Invalid receipt link: ${reason}`);
    this.name = "InvalidReceiptLinkError";
  }
}

/**
 * Encodes a receipt link. Plain receipts keep the v1 format byte for byte; a protected offer
 * (v2) must be priced in QUSDC, so the escrow can accept the very receipt the seller signed.
 */
export function encodeReceiptOffer(offer: ReceiptOffer): string {
  if (offer.protectedPay !== undefined) assertProtectable(offer);
  const json = JSON.stringify([
    offer.protectedPay === undefined ? OFFER_VERSION : PROTECTED_OFFER_VERSION,
    offer.chainId,
    offer.tradeLog,
    offer.receipt.vendor,
    offer.receipt.buyer,
    offer.receipt.orderHash,
    offer.receipt.amount.toString(),
    offer.receipt.currency,
    offer.receipt.deadline.toString(),
    offer.description,
    offer.salt,
    offer.vendorSignature,
    ...(offer.protectedPay === undefined ? [] : [offer.protectedPay]),
  ]);
  return base64urlnopad.encode(stringToBytes(json));
}

function assertProtectable(offer: ReceiptOffer): void {
  if (!isAddress(offer.protectedPay ?? "", { strict: false })) throw new InvalidReceiptLinkError("bad escrow");
  if (decodeCurrency(offer.receipt.currency) !== PROTECTED_CURRENCY) {
    throw new InvalidReceiptLinkError(`protected payments must be priced in ${PROTECTED_CURRENCY}`);
  }
  if (offer.receipt.amount === 0n) throw new InvalidReceiptLinkError("protected payments need an amount");
}

/**
 * Decodes and structurally validates a receipt link. It does **not** check signatures or
 * on-chain state — callers verify the vendor signature and registration separately.
 */
export function decodeReceiptOffer(payload: string): ReceiptOffer {
  let fields: unknown;
  try {
    fields = JSON.parse(bytesToString(base64urlnopad.decode(payload)));
  } catch {
    throw new InvalidReceiptLinkError("it is not a TrueVendor receipt");
  }
  const version = Array.isArray(fields) ? fields[0] : undefined;
  if (
    !Array.isArray(fields) ||
    !(
      (version === OFFER_VERSION && fields.length === 12) ||
      (version === PROTECTED_OFFER_VERSION && fields.length === 13)
    )
  ) {
    throw new InvalidReceiptLinkError("unsupported format");
  }
  const [, chainId, tradeLog, vendor, buyer, hash, amount, currency, deadline, description, salt, sig, escrow] =
    fields as unknown[];

  const address = (v: unknown, name: string): Address => {
    if (typeof v !== "string" || !isAddress(v, { strict: false })) throw new InvalidReceiptLinkError(`bad ${name}`);
    return v as Address;
  };
  const hex = (v: unknown, name: string, bytes?: number): Hex => {
    if (typeof v !== "string" || !isHex(v, { strict: true }) || (bytes && v.length !== 2 + bytes * 2)) {
      throw new InvalidReceiptLinkError(`bad ${name}`);
    }
    return v as Hex;
  };
  const uint = (v: unknown, name: string): bigint => {
    if (typeof v !== "string" || !/^\d{1,39}$/.test(v)) throw new InvalidReceiptLinkError(`bad ${name}`);
    const n = BigInt(v);
    if (n > MAX_UINT128) throw new InvalidReceiptLinkError(`bad ${name}`);
    return n;
  };

  if (typeof chainId !== "number" || !Number.isSafeInteger(chainId)) throw new InvalidReceiptLinkError("bad chain");
  if (typeof description !== "string" || description.length > MAX_DESCRIPTION_LENGTH) {
    throw new InvalidReceiptLinkError("bad description");
  }

  const offer: ReceiptOffer = {
    chainId,
    tradeLog: address(tradeLog, "contract"),
    receipt: {
      vendor: address(vendor, "seller"),
      buyer: address(buyer, "buyer"),
      orderHash: hex(hash, "order hash", 32),
      amount: uint(amount, "amount"),
      currency: hex(currency, "currency", 8),
      deadline: uint(deadline, "deadline"),
    },
    description,
    salt: hex(salt, "salt", 32),
    vendorSignature: hex(sig, "signature"),
  };
  if (version === PROTECTED_OFFER_VERSION) {
    offer.protectedPay = address(escrow, "escrow");
    assertProtectable(offer);
  }
  if (orderHash(offer.description, offer.salt) !== offer.receipt.orderHash) {
    throw new InvalidReceiptLinkError("the description does not match what the seller signed");
  }
  return offer;
}
