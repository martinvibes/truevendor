import { escrowId } from "@truevendor/core";
import type { Address, Hex } from "viem";
import { z } from "zod";

import { toApiEscrow, type ApiEscrow } from "@/lib/api";
import { protectedPayReader } from "@/server/escrow";
import { apiError, CORS_HEADERS, json, tooManyRequests } from "@/server/http";
import { clientIp, RateLimiter } from "@/server/rateLimit";

export const dynamic = "force-dynamic";

const limiter = new RateLimiter(30, 30);

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/).transform((v) => v as Address);
const bytes32 = z.string().regex(/^0x[0-9a-fA-F]{64}$/).transform((v) => v as Hex);

const Query = z.union([
  z.object({ id: bytes32 }),
  z.object({ vendor: address, orderHash: bytes32 }),
  z.object({ vendor: address, limit: z.coerce.number().int().min(1).max(50).default(20) }),
  z.object({ buyer: address, limit: z.coerce.number().int().min(1).max(50).default(20) }),
]);

/**
 * ProtectedPay escrows.
 *   GET /api/escrow?id=0x…                      → {"escrow": ApiEscrow | null}
 *   GET /api/escrow?vendor=0x…&orderHash=0x…    → {"escrow": ApiEscrow | null}
 *   GET /api/escrow?vendor=0x…[&limit=20]       → {"escrows": ApiEscrow[]}  newest first
 *   GET /api/escrow?buyer=0x…[&limit=20]        → {"escrows": ApiEscrow[]}  newest first
 */
export async function GET(request: Request) {
  const escrows = protectedPayReader();
  if (!escrows) return apiError(503, "not_configured", "ProtectedPay isn't enabled here.", CORS_HEADERS);

  const limit = limiter.take(clientIp(request));
  if (!limit.ok) return tooManyRequests(limit.retryAfter, CORS_HEADERS);

  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = Query.safeParse(params);
  if (!parsed.success) {
    return apiError(400, "invalid_request", "Pass id, vendor and orderHash, vendor, or buyer.", CORS_HEADERS);
  }
  const query = parsed.data;

  try {
    if ("id" in query || "orderHash" in query) {
      const id = "id" in query ? query.id : escrowId(query.vendor, query.orderHash);
      const escrow = await escrows.loadEscrow(id);
      return json<{ escrow: ApiEscrow | null }>({ escrow: escrow && toApiEscrow(escrow) }, { headers: CORS_HEADERS });
    }
    const list =
      "vendor" in query
        ? await escrows.loadVendorEscrows(query.vendor, query.limit)
        : await escrows.loadBuyerEscrows(query.buyer, query.limit);
    const now = Math.floor(Date.now() / 1000);
    return json<{ escrows: ApiEscrow[] }>({ escrows: list.map((e) => toApiEscrow(e, now)) }, { headers: CORS_HEADERS });
  } catch (error) {
    console.error("escrow read failed", error);
    return apiError(502, "chain_unavailable", "Couldn't reach QIE Mainnet. Try again in a moment.", CORS_HEADERS);
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
