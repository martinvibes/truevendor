import type { Address, PublicClient } from "viem";
import { zeroAddress } from "viem";

import { qieNameMetadataAbi, qieReverseResolverAbi } from "./abi/qieId";
import { parseChainAddress, PAYOUT_CHAINS, type PayoutChain } from "./addresses";
import { QIE_ID_METADATA_CONTRACTS, QIE_ID_REVERSE_RESOLVER } from "./contracts";
import type { PayoutAddress } from "./types";

const QIE_NAME = /^[a-z0-9-]+\.qie$/;

/** Canonical QIE ID or `null` (lookups are case-sensitive and lowercase-only). */
export function normalizeQieName(name: string): string | null {
  const normalized = name.trim().toLowerCase();
  return QIE_NAME.test(normalized) ? normalized : null;
}

/** QIE ID record keys that hold each chain's address, in priority order. */
const RECORD_KEYS: Readonly<Record<PayoutChain, readonly string[]>> = {
  evm: ["evm", "qie"],
  tron: ["tron"],
  bitcoin: ["bitcoin"],
  solana: ["solana"],
};

/**
 * Reads QIE ID directly from QIE Mainnet with the same rules as QIE's official resolver:
 * record keys first, then contracts (free before premium); empty, zero-address and malformed
 * records are ignored; a reverting contract means "no record".
 */
export class QieIdClient {
  constructor(
    private readonly client: PublicClient,
    private readonly metadataContracts: readonly Address[] = QIE_ID_METADATA_CONTRACTS,
    private readonly reverseResolver: Address = QIE_ID_REVERSE_RESOLVER,
  ) {}

  /** Raw record value under `key`, or `null`. */
  async record(name: string, key: string): Promise<string | null> {
    const values = await Promise.all(
      this.metadataContracts.map((address) =>
        this.client
          .readContract({ address, abi: qieNameMetadataAbi, functionName: "resolveMetadata", args: [name, key] })
          .catch(() => ""),
      ),
    );
    return values.find((v) => v.length > 0 && v.toLowerCase() !== zeroAddress) ?? null;
  }

  /** The validated address `name` resolves to on `chain`, or `null`. */
  async resolve(name: string, chain: PayoutChain): Promise<string | null> {
    for (const key of RECORD_KEYS[chain]) {
      const value = await this.record(name, key);
      const parsed = value ? parseChainAddress(chain, value) : null;
      if (parsed) return parsed;
    }
    return null;
  }

  async resolveAddress(name: string): Promise<Address | null> {
    return (await this.resolve(name, "evm")) as Address | null;
  }

  /** Every payout address the name publishes, on every supported chain. */
  async payoutAddresses(name: string): Promise<PayoutAddress[]> {
    const resolved = await Promise.all(PAYOUT_CHAINS.map((chain) => this.resolve(name, chain)));
    return resolved.flatMap((address, i) =>
      address ? [{ chain: PAYOUT_CHAINS[i]!, address, source: "qie-id" as const }] : [],
    );
  }

  /**
   * The name `account` presents as its default, **only if** that name resolves back to
   * `account`. QIE Mainnet shows why this matters: reverse lookups can return names whose
   * forward record points elsewhere.
   */
  async verifiedNameOf(account: Address): Promise<string | null> {
    const name = await this.client
      .readContract({ address: this.reverseResolver, abi: qieReverseResolverAbi, functionName: "resolve", args: [account] })
      .catch(() => "");
    const normalized = normalizeQieName(name);
    if (!normalized) return null;
    const forward = await this.resolveAddress(normalized);
    return forward && forward.toLowerCase() === account.toLowerCase() ? normalized : null;
  }
}
