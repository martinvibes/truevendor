import "server-only";

import type { RegistrySnapshot } from "@truevendor/core";

import { getReader } from "./chain";

/** Fresh enough for a payment check; QIE produces a block every ~3.6 s. */
const FRESH_MS = 20_000;
/** Beyond this a stale copy is not served while refreshing. */
const STALE_MS = 120_000;

let cached: { snapshot: RegistrySnapshot; at: number } | null = null;
let inflight: Promise<RegistrySnapshot> | null = null;

function refresh(): Promise<RegistrySnapshot> {
  inflight ??= getReader()
    .loadSnapshot()
    .then((snapshot) => {
      cached = { snapshot, at: Date.now() };
      return snapshot;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/**
 * The whole registry, read from chain and cached in memory with stale-while-revalidate.
 * At hackathon scale a full read is a few batched RPC calls; a production deployment would
 * index events from `startBlock` instead (see docs/architecture.md).
 */
export async function getSnapshot(): Promise<RegistrySnapshot> {
  const age = cached ? Date.now() - cached.at : Infinity;
  if (cached && age < FRESH_MS) return cached.snapshot;
  if (cached && age < STALE_MS) {
    void refresh().catch(() => undefined);
    return cached.snapshot;
  }
  return refresh();
}

/** Drops the cache so the next check sees a transaction that just landed. */
export function invalidateSnapshot(): void {
  cached = null;
}
