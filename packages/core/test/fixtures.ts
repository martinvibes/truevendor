import type { Address, Hex } from "viem";

import { maskBankAccount, parseBankDisplay, type BankId } from "../src/bank";
import { createBankAccountCommitter, createPhoneCommitter } from "../src/server";
import {
  EMPTY_TRACK_RECORD,
  type BindingView,
  type PayeeAccountView,
  type RegistrySnapshot,
  type VendorProfile,
} from "../src/types";
import { handleSubject } from "../src/verification";
import type { Platform } from "../src/platforms";

export const NOW = 1_767_225_600; // 1 Jan 2026
const DAY = 86_400;

export const PEPPER = "test-pepper-test-pepper-test-pepper-0001";
export const commitPhone = createPhoneCommitter(PEPPER);
export const commitBankAccount = createBankAccountCommitter(PEPPER);

export const ATTESTER: Address = "0x00000000000000000000000000000000000a7e57";

export const ADA_WALLET: Address = "0x1234abcd00000000000000000000000000005678";
export const ADA_TRON = "TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g";
export const ADA_BTC = "bc1q862t69r2c8ffmpdnq80y2h0wfrkrdw9hjcw5cs";
export const ADA_PHONE = "+2348031234567";
/** Ada takes transfers into GTBank and Kuda. */
export const ADA_GTBANK = "0123456789";
export const ADA_KUDA = "2001234567";
/** Both ada and kemi published this one (a shared or copied account). */
export const SHARED_ACCOUNT = "5550001111";
export const KEMI_ZENITH = "3011122233";
/** Tunde's QIE ID moved, so his account must not match. */
export const TUNDE_ACCOUNT = "4440001111";

export const KEMI_WALLET: Address = "0x00000000000000000000000000000000000be111";
export const TUNDE_WALLET: Address = "0x0000000000000000000000000000000000071de0";

let keyCounter = 0;

export function payeeAccount(nuban: string, bank: BankId | null): PayeeAccountView {
  const display = maskBankAccount(nuban, bank);
  return { subject: commitBankAccount(nuban), display, addedAt: NOW - 30 * DAY, ...parseBankDisplay(display) };
}

export function binding(
  vendor: Address,
  platform: Platform,
  display: string,
  overrides: Partial<BindingView> = {},
): BindingView {
  keyCounter += 1;
  const subject: Hex = platform === "whatsapp" ? commitPhone(ADA_PHONE) : handleSubject(display);
  const expiresAt = overrides.expiresAt ?? NOW + 180 * DAY;
  const revoked = overrides.revoked ?? false;
  return {
    key: `0x${keyCounter.toString(16).padStart(64, "0")}`,
    vendor,
    platform,
    display,
    subject,
    boundAt: NOW - 60 * DAY,
    expiresAt,
    attester: ATTESTER,
    attesterLabel: "TrueVendor Verify",
    revoked,
    active: !revoked && expiresAt > NOW,
    ...overrides,
  };
}

export const ada: VendorProfile = {
  address: ADA_WALLET,
  qieName: "adafashion.qie",
  nameCurrent: true,
  registeredAt: NOW - 90 * DAY,
  bindings: [
    binding(ADA_WALLET, "instagram", "ada.fashion"),
    binding(ADA_WALLET, "tiktok", "adafashion"),
    binding(ADA_WALLET, "whatsapp", "+234 *** *** 4567"),
  ],
  payouts: [
    { chain: "evm", address: ADA_WALLET, source: "qie-id" },
    { chain: "tron", address: ADA_TRON, source: "qie-id" },
    { chain: "bitcoin", address: ADA_BTC, source: "qie-id" },
  ],
  payeeAccounts: [
    payeeAccount(ADA_GTBANK, "gtbank"),
    payeeAccount(ADA_KUDA, "kuda"),
    payeeAccount(SHARED_ACCOUNT, null),
  ],
  record: { trades: 12, distinctBuyers: 9, openDisputes: 0, totalDisputes: 1, firstTradeAt: NOW - 80 * DAY, lastTradeAt: NOW - DAY },
};

/** Recently joined, one expired binding, one open dispute. */
export const kemi: VendorProfile = {
  address: KEMI_WALLET,
  qieName: "kemikitchen.qie",
  nameCurrent: true,
  registeredAt: NOW - 3 * DAY,
  bindings: [
    binding(KEMI_WALLET, "instagram", "kemi_kitchen"),
    binding(KEMI_WALLET, "instagram", "kemi.cakes", { expiresAt: NOW - DAY }),
    binding(KEMI_WALLET, "x", "kemi_revoked", { revoked: true }),
  ],
  payouts: [{ chain: "evm", address: KEMI_WALLET, source: "qie-id" }],
  payeeAccounts: [payeeAccount(KEMI_ZENITH, "zenith"), payeeAccount(SHARED_ACCOUNT, null)],
  record: { ...EMPTY_TRACK_RECORD, trades: 1, distinctBuyers: 1, openDisputes: 1, totalDisputes: 1 },
};

/** Their QIE ID now resolves elsewhere, so nothing about them should match. */
export const tunde: VendorProfile = {
  address: TUNDE_WALLET,
  qieName: "tundegadgets.qie",
  nameCurrent: false,
  registeredAt: NOW - 200 * DAY,
  bindings: [binding(TUNDE_WALLET, "instagram", "tunde.gadgets")],
  payouts: [],
  payeeAccounts: [payeeAccount(TUNDE_ACCOUNT, "uba")],
  record: EMPTY_TRACK_RECORD,
};

export const snapshot: RegistrySnapshot = {
  vendors: [ada, kemi, tunde],
  fetchedAt: NOW,
  blockNumber: 1_000_000n,
};
