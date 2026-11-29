import "server-only";

import { createBankAccountCommitter, createPhoneCommitter } from "@truevendor/core/server";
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

let bankCommitter: ((nuban: string) => Hex) | null | undefined;

/**
 * HMAC committer for bank account numbers, or `null` when `PHONE_PEPPER` is not set. It shares
 * the phone pepper; a separate tag keeps the two kinds of subject apart.
 */
export function bankAccountCommitment(): ((nuban: string) => Hex) | null {
  if (bankCommitter === undefined) {
    const pepper = process.env.PHONE_PEPPER;
    bankCommitter = pepper ? createBankAccountCommitter(pepper) : null;
  }
  return bankCommitter;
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
