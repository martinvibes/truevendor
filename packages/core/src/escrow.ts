import { encodeAbiParameters, keccak256, type Address, type Hex, type PublicClient } from "viem";

import { protectedPayAbi } from "./abi/generated";

/**
 * ProtectedPay, mirroring `ProtectedPay.sol`: the buyer pays a seller-signed QUSDC receipt into
 * escrow (in QUSDC, or native QIE swapped on QIEDEX). Confirming delivery with the buyer's
 * receipt signature pays the seller and records the trade; a silent buyer's payment can be
 * claimed after the release delay; a dispute freezes it until an attester splits it; the seller
 * can refund at any time.
 */

/**
 * OpenZeppelin v5 ERC-20 errors, which QUSDC reverts with (e.g. `fund` without an approval). Add
 * them to an ABI to decode those failures: `[...protectedPayAbi, ...erc20ErrorsAbi]`.
 */
export const erc20ErrorsAbi = [
  {
    type: "error",
    name: "ERC20InsufficientAllowance",
    inputs: [
      { name: "spender", type: "address" },
      { name: "allowance", type: "uint256" },
      { name: "needed", type: "uint256" },
    ],
  },
  {
    type: "error",
    name: "ERC20InsufficientBalance",
    inputs: [
      { name: "sender", type: "address" },
      { name: "balance", type: "uint256" },
      { name: "needed", type: "uint256" },
    ],
  },
  { type: "error", name: "SafeERC20FailedOperation", inputs: [{ name: "token", type: "address" }] },
] as const;

export const ESCROW_STATUSES = ["none", "funded", "disputed", "confirmed", "claimed", "refunded", "resolved"] as const;
export type EscrowStatus = (typeof ESCROW_STATUSES)[number];

export const ESCROW_STATUS_LABEL: Readonly<Record<EscrowStatus, string>> = {
  none: "Not paid yet",
  funded: "Held by ProtectedPay",
  disputed: "Disputed, payment frozen",
  confirmed: "Delivered and paid to the seller",
  claimed: "Released to the seller",
  refunded: "Refunded to the buyer",
  resolved: "Settled after review",
};

export interface EscrowView {
  id: Hex;
  vendor: Address;
  buyer: Address;
  orderHash: Hex;
  /** QUSDC held, in 6-decimal units (the receipt's amount). */
  amount: bigint;
  status: EscrowStatus;
  fundedAt: number;
  /** Unix seconds from which the seller may claim and the buyer can no longer dispute. */
  releaseAfter: number;
  /** The receipt deadline. Confirming after it still pays the seller but records no trade. */
  deadline: number;
  /** 0 while open. */
  closedAt: number;
  /** QUSDC returned to the buyer when it closed. */
  refunded: bigint;
  /** Native QIE (wei) the buyer paid through QIEDEX; 0 when paid in QUSDC. */
  qieSpent: bigint;
  /** The buyer's dispute reason; empty unless disputed. */
  reason: string;
  /** The seller's latest reply to the dispute. */
  response: string;
  /** The resolver's note when it was settled after review. */
  resolution: string;
}

/** `ProtectedPay.escrowIdOf`: one escrow per (seller, order), like TradeLog's one trade per order. */
export function escrowId(vendor: Address, orderHash: Hex): Hex {
  return keccak256(encodeAbiParameters([{ type: "address" }, { type: "bytes32" }], [vendor, orderHash]));
}

export function isEscrowOpen(status: EscrowStatus): boolean {
  return status === "funded" || status === "disputed";
}

/** What can be done to an escrow right now, matching the contract's checks. */
export interface EscrowActions {
  /** Buyer (or a relayer with the buyer's receipt signature): release to the seller. */
  confirm: boolean;
  /** Buyer: freeze the payment. Only once, only before `releaseAfter`. */
  dispute: boolean;
  /** Seller: reply to an open dispute. */
  respond: boolean;
  /** Seller: return the full payment. */
  refund: boolean;
  /** Anyone: pay a silent buyer's escrow to the seller. */
  claim: boolean;
  /** Attester or owner: split a disputed payment. */
  resolve: boolean;
  /** Whether confirming now would also record the trade (the receipt deadline hasn't passed). */
  confirmRecords: boolean;
}

export function escrowActions(escrow: EscrowView, now = Math.floor(Date.now() / 1000)): EscrowActions {
  const open = isEscrowOpen(escrow.status);
  const funded = escrow.status === "funded";
  const disputed = escrow.status === "disputed";
  return {
    confirm: open,
    dispute: funded && now < escrow.releaseAfter,
    respond: disputed,
    refund: open,
    claim: funded && now >= escrow.releaseAfter,
    resolve: disputed,
    confirmRecords: open && now <= escrow.deadline,
  };
}

/** A native-QIE price for a QUSDC amount (`ProtectedPay.quoteQie`). */
export interface QieQuote {
  /** QIE wei QIEDEX charges right now for exactly the amount; 0 if the pool can't fill it. */
  qieIn: bigint;
  /** The most `fundWithQie` will spend: the oracle price plus `maxSlippageBps`. 0 while stale. */
  maxQieIn: bigint;
  /** QIE/USD oracle answer and its decimals (8). */
  price: bigint;
  priceDecimals: number;
  priceUpdatedAt: number;
  /** Positive and no older than `maxPriceAge`; native-QIE payments are refused otherwise. */
  priceFresh: boolean;
  /** Whether `fundWithQie` would go through now: fresh price, fillable pool, within the bound. */
  payable: boolean;
  /**
   * `msg.value` to send with `fundWithQie`: the quote plus headroom for the pool moving before the
   * transaction lands, capped at `maxQieIn`. Whatever isn't spent is refunded in the same tx.
   */
  suggestedValue: bigint;
}

const BPS = 10_000n;
/** 1%: covers a block or two of pool movement on a ~$10–100 order. */
export const QIE_VALUE_HEADROOM_BPS = 100n;

export function toQieQuote(
  raw: {
    qieIn: bigint;
    maxQieIn: bigint;
    price: bigint;
    priceDecimals: number;
    priceUpdatedAt: bigint;
    priceFresh: boolean;
  },
  headroomBps = QIE_VALUE_HEADROOM_BPS,
): QieQuote {
  const payable = raw.priceFresh && raw.qieIn > 0n && raw.qieIn <= raw.maxQieIn;
  const padded = raw.qieIn + (raw.qieIn * headroomBps + BPS - 1n) / BPS;
  return {
    qieIn: raw.qieIn,
    maxQieIn: raw.maxQieIn,
    price: raw.price,
    priceDecimals: raw.priceDecimals,
    priceUpdatedAt: Number(raw.priceUpdatedAt),
    priceFresh: raw.priceFresh,
    payable,
    suggestedValue: payable ? (padded < raw.maxQieIn ? padded : raw.maxQieIn) : 0n,
  };
}

const PAGE_LIMIT = 200;

/** Reads ProtectedPay escrows into plain objects. */
export class ProtectedPayReader {
  constructor(
    private readonly client: PublicClient,
    readonly address: Address,
  ) {}

  private get contract() {
    return { address: this.address, abi: protectedPayAbi } as const;
  }

  /** One escrow with its dispute notes, or `null` if nothing was paid for it. */
  async loadEscrow(id: Hex): Promise<EscrowView | null> {
    // Notes are read for every status: an escrow refunded or confirmed mid-dispute keeps them.
    const [raw, notes] = await Promise.all([
      this.client.readContract({ ...this.contract, functionName: "getEscrow", args: [id] }),
      this.client.readContract({ ...this.contract, functionName: "disputeNotesOf", args: [id] }),
    ]);
    const status = ESCROW_STATUSES[raw.status] ?? "none";
    if (status === "none") return null;
    return {
      id,
      vendor: raw.vendor,
      buyer: raw.buyer,
      orderHash: raw.orderHash,
      amount: raw.amount,
      status,
      fundedAt: Number(raw.fundedAt),
      releaseAfter: Number(raw.releaseAfter),
      deadline: Number(raw.deadline),
      closedAt: Number(raw.closedAt),
      refunded: raw.refunded,
      qieSpent: raw.qieSpent,
      reason: notes.reason,
      response: notes.response,
      resolution: notes.resolution,
    };
  }

  /** The escrow for a seller's order, or `null` if the buyer hasn't paid it. */
  async loadEscrowFor(vendor: Address, orderHash: Hex): Promise<EscrowView | null> {
    return this.loadEscrow(escrowId(vendor, orderHash));
  }

  async quoteQie(amount: bigint): Promise<QieQuote> {
    const raw = await this.client.readContract({ ...this.contract, functionName: "quoteQie", args: [amount] });
    return toQieQuote(raw);
  }

  /** A seller's most recent escrows, newest first. */
  async loadVendorEscrows(vendor: Address, limit = 20): Promise<EscrowView[]> {
    const count = await this.client.readContract({ ...this.contract, functionName: "vendorEscrowCount", args: [vendor] });
    const [offset, take] = lastPage(count, limit);
    const ids = await this.client.readContract({
      ...this.contract,
      functionName: "escrowIdsOfVendor",
      args: [vendor, offset, take],
    });
    return this.loadMany(ids);
  }

  /** A buyer's most recent escrows, newest first. */
  async loadBuyerEscrows(buyer: Address, limit = 20): Promise<EscrowView[]> {
    const count = await this.client.readContract({ ...this.contract, functionName: "buyerEscrowCount", args: [buyer] });
    const [offset, take] = lastPage(count, limit);
    const ids = await this.client.readContract({
      ...this.contract,
      functionName: "escrowIdsOfBuyer",
      args: [buyer, offset, take],
    });
    return this.loadMany(ids);
  }

  private async loadMany(ids: readonly Hex[]): Promise<EscrowView[]> {
    const escrows = await Promise.all(ids.map((id) => this.loadEscrow(id)));
    return escrows.filter((e): e is EscrowView => e !== null).reverse();
  }
}

function lastPage(count: bigint, limit: number): [bigint, bigint] {
  const take = BigInt(Math.max(0, Math.min(limit, PAGE_LIMIT)));
  return [count > take ? count - take : 0n, take];
}
