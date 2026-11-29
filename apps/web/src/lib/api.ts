import {
  bankName,
  ESCROW_STATUS_LABEL,
  escrowActions,
  formatAmount,
  maskBankAccount,
  maskPhone,
  PROTECTED_CURRENCY,
  PAYOUT_CHAIN_LABEL,
  PLATFORM_INFO,
  shortenAddress,
  type BankId,
  type EscrowActions,
  type EscrowStatus,
  type EscrowView,
  type Identifier,
  type PayeeAccountView,
  type PayoutChain,
  type Platform,
  type QieQuote,
  type RegistrySnapshot,
  type Signal,
  type TraceStep,
  type TrackRecord,
  type Verdict,
  type VerdictStatus,
  type VendorProfile,
} from "@truevendor/core";
import type { Address, Hex } from "viem";

/**
 * The public, versioned response shape of `/api/v1/check`. The web app renders exactly what
 * integrators receive, so the two can never disagree.
 */
export interface ApiChannel {
  platform: Platform;
  platformLabel: string;
  handle: string;
  url: string | null;
  verifiedBy: string;
  verifiedAt: number;
  expiresAt: number;
  active: boolean;
}

export interface ApiPayout {
  chain: PayoutChain;
  chainLabel: string;
  address: string;
}

/**
 * A bank account the seller published themselves (no attester checks these). Only the masked
 * label is public; `subject` is the keyed commitment, needed to remove it.
 */
export interface ApiPayeeAccount {
  subject: Hex;
  /** e.g. "GTBank ····6789". */
  display: string;
  bank: BankId | null;
  bankName: string | null;
  last4: string | null;
  addedAt: number;
}

export interface ApiVendor {
  qieName: string;
  wallet: Address;
  profileUrl: string;
  nameCurrent: boolean;
  registeredAt: number;
  channels: ApiChannel[];
  payouts: ApiPayout[];
  payeeAccounts: ApiPayeeAccount[];
  record: TrackRecord;
}

export interface ApiSuggestion {
  qieName: string;
  profileUrl: string;
  /** The genuine value the input imitates. */
  value: string;
  platform: Platform | null;
  chain: PayoutChain | null;
  reason: string;
  explanation: string;
}

export interface ApiInput {
  kind: Identifier["kind"];
  /** Human label, e.g. "Instagram @ada_fashion". Phone numbers and bank accounts are masked. */
  label: string;
  /** Comparable value (handle, address or name) used to show character differences. */
  value: string | null;
}

export interface ApiVerdict {
  status: VerdictStatus;
  headline: string;
  detail: string;
  input: ApiInput;
  matchedBy: "channel" | "payout_address" | "wallet" | "qie_name" | "bank_account" | null;
  vendor: ApiVendor | null;
  /** Bank account checks: every verified seller that published the account (empty otherwise). */
  listedBy: { qieName: string; profileUrl: string }[];
  suggestions: ApiSuggestion[];
  signals: Signal[];
  /** What the engine checked, step by step, for "What we checked". */
  trace: TraceStep[];
  checkedAt: number;
  blockNumber: string;
}

export interface ApiError {
  error: { code: string; message: string };
}

/**
 * A ProtectedPay escrow, from `GET /api/escrow`. Token amounts are decimal strings in their
 * smallest unit (QUSDC: 6 decimals; QIE: 18), times are Unix seconds.
 */
export interface ApiEscrow {
  id: Hex;
  vendor: Address;
  buyer: Address;
  orderHash: Hex;
  /** QUSDC held, 6-decimal units. */
  amount: string;
  /** e.g. "QUSDC 25.50". */
  amountLabel: string;
  status: EscrowStatus;
  statusLabel: string;
  fundedAt: number;
  /** From here the seller can claim and the buyer can no longer dispute. */
  releaseAfter: number;
  /** Receipt deadline: confirming after it pays the seller but records no trade. */
  deadline: number;
  closedAt: number;
  /** QUSDC returned to the buyer, 6-decimal units. */
  refunded: string;
  /** Native QIE (wei) the buyer paid through QIEDEX; "0" when paid in QUSDC. */
  qieSpent: string;
  reason: string;
  response: string;
  resolution: string;
  /** What can be done right now (as of `checkedAt`). */
  actions: EscrowActions;
  checkedAt: number;
}

/** `GET /api/escrow/quote?amount=`: what paying in native QIE costs right now. Wei strings. */
export interface ApiQieQuote {
  /** QUSDC requested, 6-decimal units. */
  amount: string;
  qieIn: string;
  maxQieIn: string;
  /** Send this as `value` with `fundWithQie`; unused QIE is refunded. "0" when not payable. */
  suggestedValue: string;
  payable: boolean;
  priceFresh: boolean;
  /** QIE/USD with `priceDecimals` decimals. */
  price: string;
  priceDecimals: number;
  priceUpdatedAt: number;
}

export function toApiEscrow(escrow: EscrowView, now = Math.floor(Date.now() / 1000)): ApiEscrow {
  return {
    id: escrow.id,
    vendor: escrow.vendor,
    buyer: escrow.buyer,
    orderHash: escrow.orderHash,
    amount: escrow.amount.toString(),
    amountLabel: formatAmount(escrow.amount, PROTECTED_CURRENCY),
    status: escrow.status,
    statusLabel: ESCROW_STATUS_LABEL[escrow.status],
    fundedAt: escrow.fundedAt,
    releaseAfter: escrow.releaseAfter,
    deadline: escrow.deadline,
    closedAt: escrow.closedAt,
    refunded: escrow.refunded.toString(),
    qieSpent: escrow.qieSpent.toString(),
    reason: escrow.reason,
    response: escrow.response,
    resolution: escrow.resolution,
    actions: escrowActions(escrow, now),
    checkedAt: now,
  };
}

export function toApiQieQuote(amount: bigint, quote: QieQuote): ApiQieQuote {
  return {
    amount: amount.toString(),
    qieIn: quote.qieIn.toString(),
    maxQieIn: quote.maxQieIn.toString(),
    suggestedValue: quote.suggestedValue.toString(),
    payable: quote.payable,
    priceFresh: quote.priceFresh,
    price: quote.price.toString(),
    priceDecimals: quote.priceDecimals,
    priceUpdatedAt: quote.priceUpdatedAt,
  };
}

export function describeInput(identifier: Identifier): ApiInput {
  switch (identifier.kind) {
    case "handle":
      return {
        kind: "handle",
        label: identifier.platform
          ? `${PLATFORM_INFO[identifier.platform].label} @${identifier.handle}`
          : `@${identifier.handle}`,
        value: identifier.handle,
      };
    case "phone":
      return { kind: "phone", label: `WhatsApp ${maskPhone(identifier.e164)}`, value: null };
    case "bankAccount":
      return { kind: "bankAccount", label: maskBankAccount(identifier.nuban, identifier.bank), value: null };
    case "address":
      return {
        kind: "address",
        label: `${PAYOUT_CHAIN_LABEL[identifier.chain]} ${shortenAddress(identifier.address)}`,
        value: identifier.address,
      };
    case "qieName":
      return { kind: "qieName", label: identifier.name, value: identifier.name };
    case "unknown":
      return { kind: "unknown", label: identifier.raw.slice(0, 64), value: null };
  }
}

export function profilePath(qieName: string): string {
  return `/v/${encodeURIComponent(qieName)}`;
}

export function toApiVendor(vendor: VendorProfile, origin: string): ApiVendor {
  return {
    qieName: vendor.qieName,
    wallet: vendor.address,
    profileUrl: origin + profilePath(vendor.qieName),
    nameCurrent: vendor.nameCurrent,
    registeredAt: vendor.registeredAt,
    channels: vendor.bindings.map((b) => {
      const info = PLATFORM_INFO[b.platform];
      return {
        platform: b.platform,
        platformLabel: info.label,
        handle: b.display,
        url: info.profileUrl && !info.isPrivate ? info.profileUrl(b.display) : null,
        verifiedBy: b.attesterLabel,
        verifiedAt: b.boundAt,
        expiresAt: b.expiresAt,
        active: b.active,
      };
    }),
    payouts: vendor.payouts.map((p) => ({ chain: p.chain, chainLabel: PAYOUT_CHAIN_LABEL[p.chain], address: p.address })),
    payeeAccounts: (vendor.payeeAccounts ?? []).map(toApiPayeeAccount),
    record: vendor.record,
  };
}

export function toApiPayeeAccount(account: PayeeAccountView): ApiPayeeAccount {
  return {
    subject: account.subject,
    display: account.display,
    bank: account.bank,
    bankName: account.bank && bankName(account.bank),
    last4: account.last4,
    addedAt: account.addedAt,
  };
}

const MATCHED_BY = {
  binding: "channel",
  payout: "payout_address",
  wallet: "wallet",
  name: "qie_name",
  bankAccount: "bank_account",
} as const;

export function toApiVerdict(
  verdict: Verdict,
  snapshot: RegistrySnapshot,
  origin: string,
  trace: TraceStep[],
): ApiVerdict {
  return {
    status: verdict.status,
    headline: verdict.headline,
    detail: verdict.detail,
    input: describeInput(verdict.identifier),
    matchedBy: verdict.via ? MATCHED_BY[verdict.via.type] : null,
    vendor: verdict.vendor ? toApiVendor(verdict.vendor, origin) : null,
    listedBy: (verdict.listedBy ?? []).map((v) => ({ qieName: v.qieName, profileUrl: origin + profilePath(v.qieName) })),
    suggestions: verdict.suggestions.map((s) => ({
      qieName: s.vendor.qieName,
      profileUrl: origin + profilePath(s.vendor.qieName),
      value: s.value,
      platform: s.platform ?? null,
      chain: s.chain ?? null,
      reason: s.reason,
      explanation: s.explanation,
    })),
    signals: verdict.signals,
    trace,
    checkedAt: verdict.checkedAt,
    blockNumber: snapshot.blockNumber.toString(),
  };
}
