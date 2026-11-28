import { sha256 } from "@noble/hashes/sha256";
import { base58, bech32, bech32m, createBase58check } from "@scure/base";
import { getAddress, isAddress } from "viem";

/**
 * Chains whose payout addresses QIE ID can store (record keys `evm`, `tron`, `bitcoin`,
 * `solana`). Validation mirrors QIE's own resolver (qie-blockchain/qie-id-snap).
 */
export const PAYOUT_CHAINS = ["evm", "tron", "bitcoin", "solana"] as const;
export type PayoutChain = (typeof PAYOUT_CHAINS)[number];

export const PAYOUT_CHAIN_LABEL: Readonly<Record<PayoutChain, string>> = {
  evm: "QIE / EVM",
  tron: "TRON (USDT-TRC20)",
  bitcoin: "Bitcoin",
  solana: "Solana",
};

const base58check = createBase58check(sha256);
const TRON_VERSION = 0x41;
const BITCOIN_BASE58_VERSIONS = [0x00, 0x05];

function attempt<T>(fn: () => T): T | null {
  try {
    return fn();
  } catch {
    return null;
  }
}

export function parseEvmAddress(value: string): `0x${string}` | null {
  const trimmed = value.trim();
  return isAddress(trimmed, { strict: false }) ? getAddress(trimmed) : null;
}

export function parseTronAddress(value: string): string | null {
  const trimmed = value.trim();
  const payload = attempt(() => base58check.decode(trimmed));
  return payload?.length === 21 && payload[0] === TRON_VERSION ? trimmed : null;
}

export function parseSolanaAddress(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < 32 || trimmed.length > 44) return null;
  return attempt(() => base58.decode(trimmed))?.length === 32 ? trimmed : null;
}

export function parseBitcoinAddress(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.toLowerCase().startsWith("bc1")) {
    return isSegwit(trimmed.toLowerCase()) ? trimmed.toLowerCase() : null;
  }
  const payload = attempt(() => base58check.decode(trimmed));
  const version = payload?.[0];
  return payload?.length === 21 && version !== undefined && BITCOIN_BASE58_VERSIONS.includes(version)
    ? trimmed
    : null;
}

function isSegwit(value: string): boolean {
  const asBech = value as `${string}1${string}`;
  const v0 = attempt(() => bech32.decode(asBech));
  if (v0?.prefix === "bc" && v0.words[0] === 0) {
    const program = bech32.fromWords(v0.words.slice(1));
    return program.length === 20 || program.length === 32;
  }
  const v1 = attempt(() => bech32m.decode(asBech));
  if (v1?.prefix === "bc" && v1.words[0] === 1) {
    return bech32m.fromWords(v1.words.slice(1)).length === 32;
  }
  return false;
}

const PARSERS: Readonly<Record<PayoutChain, (value: string) => string | null>> = {
  evm: parseEvmAddress,
  tron: parseTronAddress,
  bitcoin: parseBitcoinAddress,
  solana: parseSolanaAddress,
};

/** Validates `value` as an address on `chain`, returning its canonical form. */
export function parseChainAddress(chain: PayoutChain, value: string): string | null {
  return PARSERS[chain](value);
}

/**
 * Detects which payout chain an address belongs to. Order matters: EVM and TRON have
 * unambiguous prefixes; Bitcoin base58 and Solana base58 differ by decoded length.
 */
export function detectAddress(value: string): { chain: PayoutChain; address: string } | null {
  for (const chain of ["evm", "tron", "bitcoin", "solana"] as const) {
    const address = PARSERS[chain](value);
    if (address) return { chain, address };
  }
  return null;
}

/** Canonical comparison key: EVM and bech32 addresses are case-insensitive, base58 is not. */
export function addressKey(chain: PayoutChain, address: string): string {
  if (chain === "evm") return address.toLowerCase();
  if (chain === "bitcoin" && address.toLowerCase().startsWith("bc1")) return address.toLowerCase();
  return address;
}

export function sameAddress(chain: PayoutChain, a: string, b: string): boolean {
  return addressKey(chain, a) === addressKey(chain, b);
}

/** "TUNGxJ…ZnQ6g" — keeps enough characters on both ends to spot poisoning attempts. */
export function shortenAddress(address: string, head = 6, tail = 5): string {
  if (address.length <= head + tail + 1) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}
