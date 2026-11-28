import "server-only";

import { qieMainnet, TrueVendorReader } from "@truevendor/core";
import { createPublicClient, fallback, http, type PublicClient } from "viem";

import { deployment, rpcUrls } from "@/lib/config";

/** One shared client: requests are batched per tick and fail over across QIE's RPCs. */
export const publicClient: PublicClient = createPublicClient({
  chain: qieMainnet,
  transport: fallback(rpcUrls.map((url) => http(url, { batch: true, timeout: 10_000, retryCount: 1 }))),
});

export class NotConfiguredError extends Error {
  constructor() {
    super("TrueVendor contracts are not configured for this deployment.");
    this.name = "NotConfiguredError";
  }
}

let reader: TrueVendorReader | null = null;

export function getReader(): TrueVendorReader {
  if (!deployment) throw new NotConfiguredError();
  reader ??= new TrueVendorReader(publicClient, deployment);
  return reader;
}
