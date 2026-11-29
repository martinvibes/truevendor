"use client";

import type { Address, Hex } from "viem";

/**
 * Things only this browser knows: the receipts the seller signed here (the description and the
 * link never go on-chain) and whether they finished the first-run setup. Every read and write is
 * guarded, since storage can be missing or blocked.
 */

export type SetupFlag = "skipped" | "shared";

export interface SentReceipt {
  orderHash: Hex;
  description: string;
  /** Minor units, as a decimal string (JSON has no bigint). */
  amount: string;
  currency: string;
  buyer: Address;
  buyerLabel: string;
  link: string;
  /** Unix seconds. */
  createdAt: number;
  /** Unix seconds after which the buyer can no longer co-sign. */
  deadline: number;
}

const MAX_KEPT = 50;
const setupKey = (address: Address) => `tv-setup:${address.toLowerCase()}`;
const receiptsKey = (address: Address) => `tv-receipts:${address.toLowerCase()}`;

export function readSetupFlag(address: Address): SetupFlag | null {
  try {
    const value = localStorage.getItem(setupKey(address));
    return value === "skipped" || value === "shared" ? value : null;
  } catch {
    return null;
  }
}

export function writeSetupFlag(address: Address, flag: SetupFlag) {
  try {
    localStorage.setItem(setupKey(address), flag);
  } catch {}
}

function isSentReceipt(value: unknown): value is SentReceipt {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.orderHash === "string" &&
    typeof r.description === "string" &&
    typeof r.amount === "string" &&
    /^\d+$/.test(r.amount) &&
    typeof r.currency === "string" &&
    typeof r.buyer === "string" &&
    typeof r.buyerLabel === "string" &&
    typeof r.link === "string" &&
    typeof r.createdAt === "number" &&
    typeof r.deadline === "number"
  );
}

/** Newest first. */
export function readSentReceipts(address: Address): SentReceipt[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(receiptsKey(address)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isSentReceipt) : [];
  } catch {
    return [];
  }
}

export function saveSentReceipt(address: Address, receipt: SentReceipt): SentReceipt[] {
  const next = [receipt, ...readSentReceipts(address).filter((r) => r.orderHash !== receipt.orderHash)].slice(0, MAX_KEPT);
  try {
    localStorage.setItem(receiptsKey(address), JSON.stringify(next));
  } catch {}
  return next;
}
