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
  /** Minor units (hundredths) of `currency`. */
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

/** Parses "25,000" or "25000.50" into minor units. Returns `null` for anything else. */
export function parseAmount(value: string): bigint | null {
  const cleaned = value.replace(/[,\s_]/g, "");
  const match = /^(\d{1,30})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const minor = BigInt(match[1]!) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
  return minor > 0n && minor <= MAX_UINT128 ? minor : null;
}

/** `₦25,000` or `₦25,000.50`. */
export function formatAmount(amount: bigint, currency: string): string {
  const whole = amount / 100n;
  const cents = amount % 100n;
  const symbol = CURRENCIES[currency as CurrencyCode]?.symbol ?? `${currency} `;
  const wholeText = whole.toLocaleString("en-US");
  return cents === 0n ? `${symbol}${wholeText}` : `${symbol}${wholeText}.${cents.toString().padStart(2, "0")}`;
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
}

const OFFER_VERSION = 1;

export function encodeReceiptOffer(offer: ReceiptOffer): string {
  const json = JSON.stringify([
    OFFER_VERSION,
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
  ]);
  return base64urlnopad.encode(stringToBytes(json));
}

export class InvalidReceiptLinkError extends Error {
  constructor(reason: string) {
    super(`Invalid receipt link: ${reason}`);
    this.name = "InvalidReceiptLinkError";
  }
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
  if (!Array.isArray(fields) || fields.length !== 12 || fields[0] !== OFFER_VERSION) {
    throw new InvalidReceiptLinkError("unsupported format");
  }
  const [, chainId, tradeLog, vendor, buyer, hash, amount, currency, deadline, description, salt, sig] =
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
  if (orderHash(offer.description, offer.salt) !== offer.receipt.orderHash) {
    throw new InvalidReceiptLinkError("the description does not match what the seller signed");
  }
  return offer;
}
