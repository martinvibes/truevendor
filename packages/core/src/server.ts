import { hmac } from "@noble/hashes/hmac";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex, stringToBytes, type Hex } from "viem";

/**
 * Server-only helpers. Never import this module from client code: it handles the pepper
 * that keeps WhatsApp numbers private.
 */

const PHONE_TAG = "truevendor:phone:v1:";
const MIN_PEPPER_BYTES = 32;

/**
 * Creates the keyed commitment stored on-chain in place of a WhatsApp number.
 *
 * A plain hash of a phone number is reversible by brute force (there are only ~10^10 Nigerian
 * mobile numbers), so the commitment is an HMAC under a server-held pepper. Lookups go through
 * the rate-limited API instead of being computable by anyone.
 */
export function createPhoneCommitter(pepper: string): (e164: string) => Hex {
  const key = stringToBytes(pepper);
  if (key.length < MIN_PEPPER_BYTES) {
    throw new Error(`PHONE_PEPPER must be at least ${MIN_PEPPER_BYTES} bytes`);
  }
  return (e164: string) => {
    if (!/^\+\d{8,15}$/.test(e164)) throw new Error("Expected an E.164 phone number");
    return bytesToHex(hmac(sha256, key, stringToBytes(PHONE_TAG + e164)));
  };
}
