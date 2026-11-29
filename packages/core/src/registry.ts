import type { Address, Hex, PublicClient } from "viem";

import { tradeLogAbi, trueVendorRegistryAbi } from "./abi/generated";
import { parseBankDisplay } from "./bank";
import type { TrueVendorDeployment } from "./contracts";
import { platformFromIndex } from "./platforms";
import { QieIdClient } from "./qieId";
import { decodeCurrency } from "./receipts";
import {
  DISPUTE_STATUSES,
  REQUEST_STATUSES,
  type BindingRequestView,
  type BindingView,
  type PayeeAccountView,
  type RegistrySnapshot,
  type TrackRecord,
  type TradeView,
  type VendorProfile,
} from "./types";

const PAGE_SIZE = 200n;

/**
 * Reads the TrueVendor registry and trade log from chain into plain objects. Every value
 * shown to a buyer comes from here or from QIE ID — there is no off-chain database.
 */
export class TrueVendorReader {
  readonly qieId: QieIdClient;
  private disputeWindow: Promise<bigint> | null = null;

  constructor(
    private readonly client: PublicClient,
    private readonly deployment: TrueVendorDeployment,
    qieId?: QieIdClient,
  ) {
    this.qieId = qieId ?? new QieIdClient(client);
  }

  private get registry() {
    return { address: this.deployment.registry, abi: trueVendorRegistryAbi } as const;
  }

  private get tradeLog() {
    return { address: this.deployment.tradeLog, abi: tradeLogAbi } as const;
  }

  /** Reads every vendor with their bindings, QIE ID payout addresses and track record. */
  async loadSnapshot(): Promise<RegistrySnapshot> {
    const [blockNumber, addresses] = await Promise.all([
      this.client.getBlockNumber(),
      this.vendorAddresses(),
    ]);
    const labels = new Map<Address, Promise<string>>();
    const vendors = await Promise.all(addresses.map((a) => this.loadVendorWithLabels(a, labels)));
    return {
      vendors: vendors.filter((v): v is VendorProfile => v !== null),
      fetchedAt: Math.floor(Date.now() / 1000),
      blockNumber,
    };
  }

  /** One vendor's full profile, or `null` if the address is not registered. */
  async loadVendor(address: Address): Promise<VendorProfile | null> {
    return this.loadVendorWithLabels(address, new Map());
  }

  async vendorOfName(name: string): Promise<Address | null> {
    const vendor = await this.client.readContract({ ...this.registry, functionName: "vendorOfName", args: [name] });
    return /^0x0{40}$/i.test(vendor) ? null : vendor;
  }

  async isAttester(account: Address): Promise<boolean> {
    return this.client.readContract({ ...this.registry, functionName: "isAttester", args: [account] });
  }

  /** Most recent binding requests first. */
  async loadRequests(limit = 100): Promise<BindingRequestView[]> {
    const count = await this.client.readContract({ ...this.registry, functionName: "requestCount" });
    const take = BigInt(Math.min(limit, Number(PAGE_SIZE)));
    const offset = count > take ? count - take : 0n;
    const page = await this.client.readContract({
      ...this.registry,
      functionName: "requestsPage",
      args: [offset, take],
    });
    return page
      .map((r, i) => ({
        id: Number(offset) + i,
        vendor: r.vendor,
        platform: platformFromIndex(r.platform),
        status: REQUEST_STATUSES[r.status] ?? "none",
        createdAt: Number(r.createdAt),
        decidedAt: Number(r.decidedAt),
        decidedBy: r.decidedBy,
        subject: r.subject,
        display: r.display,
      }))
      .reverse();
  }

  /** One recorded trade with its dispute text. */
  async loadTrade(tradeId: number): Promise<TradeView> {
    const id = BigInt(tradeId);
    this.disputeWindow ??= this.client.readContract({ ...this.tradeLog, functionName: "DISPUTE_WINDOW" });
    const [trade, window] = await Promise.all([
      this.client.readContract({ ...this.tradeLog, functionName: "getTrade", args: [id] }),
      this.disputeWindow,
    ]);
    const dispute = DISPUTE_STATUSES[trade.dispute] ?? "none";
    const notes =
      dispute === "none"
        ? { reason: "", response: "" }
        : await this.client.readContract({ ...this.tradeLog, functionName: "disputeNotesOf", args: [id] });
    return {
      id: tradeId,
      vendor: trade.vendor,
      buyer: trade.buyer,
      orderHash: trade.orderHash,
      amount: trade.amount,
      currency: decodeCurrency(trade.currency),
      recordedAt: Number(trade.recordedAt),
      dispute,
      disputeClosesAt: Number(trade.recordedAt + window),
      reason: notes.reason,
      response: notes.response,
    };
  }

  /** A vendor's most recent co-signed deliveries, newest first. */
  async loadTrades(vendor: Address, limit = 20): Promise<TradeView[]> {
    const stats = await this.client.readContract({ ...this.tradeLog, functionName: "statsOf", args: [vendor] });
    const count = BigInt(stats.trades);
    const take = BigInt(Math.min(limit, Number(PAGE_SIZE)));
    const offset = count > take ? count - take : 0n;
    const ids = await this.client.readContract({
      ...this.tradeLog,
      functionName: "tradeIdsOf",
      args: [vendor, offset, take],
    });
    const trades = await Promise.all(ids.map((id) => this.loadTrade(Number(id))));
    return trades.reverse();
  }

  private async vendorAddresses(): Promise<Address[]> {
    const count = await this.client.readContract({ ...this.registry, functionName: "vendorCount" });
    const pages: Promise<readonly Address[]>[] = [];
    for (let offset = 0n; offset < count; offset += PAGE_SIZE) {
      pages.push(
        this.client.readContract({ ...this.registry, functionName: "vendorsPage", args: [offset, PAGE_SIZE] }),
      );
    }
    return (await Promise.all(pages)).flat();
  }

  private async loadVendorWithLabels(
    address: Address,
    labels: Map<Address, Promise<string>>,
  ): Promise<VendorProfile | null> {
    const [vendor, keys, stats, payeeAccounts] = await Promise.all([
      this.client.readContract({ ...this.registry, functionName: "getVendor", args: [address] }),
      this.client.readContract({ ...this.registry, functionName: "bindingKeysOf", args: [address] }),
      this.client.readContract({ ...this.tradeLog, functionName: "statsOf", args: [address] }),
      this.loadPayeeAccounts(address),
    ]);
    if (vendor.registeredAt === 0n) return null;

    const now = Math.floor(Date.now() / 1000);
    const [bindings, nameOwner, payouts] = await Promise.all([
      Promise.all(keys.map((key) => this.loadBinding(key, now, labels))),
      vendor.qieName ? this.qieId.resolveAddress(vendor.qieName) : Promise.resolve(null),
      vendor.qieName ? this.qieId.payoutAddresses(vendor.qieName) : Promise.resolve([]),
    ]);
    const nameCurrent = !!nameOwner && nameOwner.toLowerCase() === address.toLowerCase();

    return {
      address,
      qieName: vendor.qieName,
      nameCurrent,
      registeredAt: Number(vendor.registeredAt),
      // A key may have been re-bound to another vendor since; only keep this vendor's.
      bindings: bindings.filter((b) => b.vendor.toLowerCase() === address.toLowerCase()),
      // Payout addresses are only trustworthy while the name still points at the vendor.
      payouts: nameCurrent ? payouts : [],
      payeeAccounts,
      record: toTrackRecord(stats),
    };
  }

  /**
   * The bank accounts a vendor published. A registry deployed before they existed has none, and
   * that must never break the rest of the snapshot.
   */
  async loadPayeeAccounts(address: Address): Promise<PayeeAccountView[]> {
    try {
      const accounts = await this.client.readContract({
        ...this.registry,
        functionName: "payeeAccountsOf",
        args: [address],
      });
      return accounts.map((a) => ({
        subject: a.subject,
        display: a.display,
        addedAt: Number(a.addedAt),
        ...parseBankDisplay(a.display),
      }));
    } catch (error) {
      if (isMissingFunction(error)) return [];
      throw error;
    }
  }

  private async loadBinding(
    key: Hex,
    now: number,
    labels: Map<Address, Promise<string>>,
  ): Promise<BindingView> {
    const b = await this.client.readContract({ ...this.registry, functionName: "getBinding", args: [key] });
    let label = labels.get(b.attester);
    if (!label) {
      label = this.client.readContract({ ...this.registry, functionName: "attesterLabel", args: [b.attester] });
      labels.set(b.attester, label);
    }
    const expiresAt = Number(b.expiresAt);
    return {
      key,
      vendor: b.vendor,
      platform: platformFromIndex(b.platform),
      display: b.display,
      subject: b.subject,
      boundAt: Number(b.boundAt),
      expiresAt,
      attester: b.attester,
      attesterLabel: await label,
      revoked: b.revoked,
      active: !b.revoked && expiresAt > now,
    };
  }
}

/**
 * The call reverted or returned nothing: on a registry deployed before payee accounts, the
 * function doesn't exist. Transport failures are not this and still throw.
 */
function isMissingFunction(error: unknown): boolean {
  // Match by name, not instanceof: the web app and core can each load their own copy of viem.
  for (let e: unknown = error; e instanceof Error; e = e.cause) {
    if (e.name === "ContractFunctionRevertedError" || e.name === "ContractFunctionZeroDataError") return true;
  }
  return false;
}

function toTrackRecord(stats: {
  trades: number;
  distinctBuyers: number;
  openDisputes: number;
  totalDisputes: number;
  firstTradeAt: bigint;
  lastTradeAt: bigint;
}): TrackRecord {
  return {
    trades: stats.trades,
    distinctBuyers: stats.distinctBuyers,
    openDisputes: stats.openDisputes,
    totalDisputes: stats.totalDisputes,
    firstTradeAt: Number(stats.firstTradeAt),
    lastTradeAt: Number(stats.lastTradeAt),
  };
}
