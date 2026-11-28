import "server-only";

import { createPhoneCommitter } from "@truevendor/core/server";
import type { Hex } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";

let committer: ((e164: string) => Hex) | null | undefined;

/** HMAC committer for WhatsApp numbers, or `null` when `PHONE_PEPPER` is not set. */
export function phoneCommitment(): ((e164: string) => Hex) | null {
  if (committer === undefined) {
    const pepper = process.env.PHONE_PEPPER;
    committer = pepper ? createPhoneCommitter(pepper) : null;
  }
  return committer;
}

let relayer: PrivateKeyAccount | null | undefined;

/** The gas-sponsoring account, or `null` when `RELAYER_PRIVATE_KEY` is not set. */
export function relayerAccount(): PrivateKeyAccount | null {
  if (relayer === undefined) {
    const key = process.env.RELAYER_PRIVATE_KEY;
    relayer = key && /^0x[0-9a-fA-F]{64}$/.test(key) ? privateKeyToAccount(key as Hex) : null;
  }
  return relayer;
}
