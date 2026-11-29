import type { Address, Hex } from "viem";

import type { PayoutChain } from "./addresses";
import type { BankId } from "./bank";
import type { Platform } from "./platforms";

/** A sales channel bound to a vendor, as read from the registry. */
export interface BindingView {
  key: Hex;
  vendor: Address;
  platform: Platform;
  /** Normalised handle, or a masked phone hint for WhatsApp. */
  display: string;
  subject: Hex;
  boundAt: number;
  expiresAt: number;
  attester: Address;
  attesterLabel: string;
  revoked: boolean;
  /** Not revoked and not expired at read time. */
  active: boolean;
}

/** A payout address read from the vendor's QIE ID records. */
export interface PayoutAddress {
  chain: PayoutChain;
  address: string;
  /** Where the address came from. Only QIE ID records are trusted for payee confirmation. */
  source: "qie-id";
}

/**
 * A bank account the seller published for payments, read from the registry. Sellers add these
 * themselves (no attester checks them); only a keyed commitment of the number is on-chain.
 */
export interface PayeeAccountView {
  subject: Hex;
  /** The masked label the seller published, e.g. "GTBank ····6789". */
  display: string;
  addedAt: number;
  /** Parsed from `display`; null when it doesn't name a bank we know. */
  bank: BankId | null;
  last4: string | null;
}

export interface TrackRecord {
  trades: number;
  distinctBuyers: number;
  openDisputes: number;
  totalDisputes: number;
  firstTradeAt: number;
  lastTradeAt: number;
}

export interface VendorProfile {
  address: Address;
  /** Empty when the vendor's name was released to a new owner. */
  qieName: string;
  /** Whether the QIE ID still resolves to this vendor right now. */
  nameCurrent: boolean;
  registeredAt: number;
  bindings: BindingView[];
  payouts: PayoutAddress[];
  /** Self-published bank accounts. Always set by the reader; optional for older snapshots. */
  payeeAccounts?: PayeeAccountView[];
  record: TrackRecord;
}

/** Everything the verdict engine needs, read in one pass. */
export interface RegistrySnapshot {
  vendors: VendorProfile[];
  /** Unix seconds. */
  fetchedAt: number;
  blockNumber: bigint;
}

export const REQUEST_STATUSES = ["none", "pending", "approved", "rejected", "cancelled"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** Mirrors `ITradeLog.DisputeStatus`. */
export const DISPUTE_STATUSES = ["none", "open", "withdrawn"] as const;
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

/** A delivery receipt recorded on-chain, with any dispute about it. */
export interface TradeView {
  id: number;
  vendor: Address;
  buyer: Address;
  orderHash: Hex;
  /** Minor units of `currency`; 0 when undisclosed. */
  amount: bigint;
  /** e.g. "NGN"; empty when undisclosed. */
  currency: string;
  recordedAt: number;
  dispute: DisputeStatus;
  /** Unix seconds after which the buyer can no longer open a dispute. */
  disputeClosesAt: number;
  /** The buyer's reason; empty unless disputed. */
  reason: string;
  /** The seller's latest public reply; empty if they haven't replied. */
  response: string;
}

export interface BindingRequestView {
  id: number;
  vendor: Address;
  platform: Platform;
  status: RequestStatus;
  createdAt: number;
  decidedAt: number;
  decidedBy: Address;
  subject: Hex;
  display: string;
}

export const EMPTY_TRACK_RECORD: TrackRecord = Object.freeze({
  trades: 0,
  distinctBuyers: 0,
  openDisputes: 0,
  totalDisputes: 0,
  firstTradeAt: 0,
  lastTradeAt: 0,
});
