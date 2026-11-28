import { base32crockford } from "@scure/base";
import { encodeAbiParameters, getAddress, hexToBytes, keccak256, stringToHex, type Address, type Hex } from "viem";

import { PLATFORM_INFO, type Platform } from "./platforms";

/**
 * Bio codes: how a seller proves they control a social account.
 *
 * The seller places a short code in the account's bio (or, for WhatsApp, sends it from the
 * number). The code is derived from the binding being requested, so the attester console can
 * recompute it from on-chain data alone — there is no secret and no server state. A copycat
 * requesting the same handle from their own wallet gets a different code, which they cannot
 * place in the genuine seller's bio.
 */

const DOMAIN_TAG = stringToHex("truevendor:bio-code:v1", { size: 32 });
const CODE_CHARS = 6;

export interface BioCodeInput {
  chainId: number;
  registry: Address;
  vendor: Address;
  platform: Platform;
  /** The binding subject: `keccak256(handle)` or the phone commitment. */
  subject: Hex;
}

/** e.g. `TV-7K2M9Q`. Crockford base32 avoids I/L/O/U, so it survives being read aloud. */
export function bioCode({ chainId, registry, vendor, platform, subject }: BioCodeInput): string {
  const digest = keccak256(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "uint256" },
        { type: "address" },
        { type: "address" },
        { type: "uint8" },
        { type: "bytes32" },
      ],
      [DOMAIN_TAG, BigInt(chainId), getAddress(registry), getAddress(vendor), PLATFORM_INFO[platform].index, subject],
    ),
  );
  const encoded = base32crockford.encode(hexToBytes(digest).slice(0, 4));
  return `TV-${encoded.slice(0, CODE_CHARS)}`;
}

/** Whether `text` (a bio, a message) contains `code`, tolerating case and stray whitespace. */
export function containsBioCode(text: string, code: string): boolean {
  const compact = (value: string) => value.toUpperCase().replace(/[\s\-–—]/g, "");
  return compact(text).includes(compact(code));
}

/** Subject for a public handle: must match the registry's `keccak256(bytes(handle))`. */
export function handleSubject(handle: string): Hex {
  return keccak256(stringToHex(handle));
}
