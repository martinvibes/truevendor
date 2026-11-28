import "server-only";

import { normalizeQieName, type VendorProfile } from "@truevendor/core";
import { cache } from "react";

import { getReader } from "@/server/chain";

export interface VendorLookup {
  /** The normalised QIE ID, or null when the URL segment isn't a valid name. */
  name: string | null;
  vendor: VendorProfile | null;
}

/** Resolves a `/v/<name>` URL segment to a registered seller. Cached per request, so metadata and page share one read. */
export const vendorByName = cache(async (segment: string): Promise<VendorLookup> => {
  const name = normalizeQieName(decodeURIComponent(segment));
  if (!name) return { name: null, vendor: null };
  const reader = getReader();
  const address = await reader.vendorOfName(name);
  return { name, vendor: address ? await reader.loadVendor(address) : null };
});
