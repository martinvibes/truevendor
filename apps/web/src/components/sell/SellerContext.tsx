"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { BindingRequestView, TradeView, VendorProfile } from "@truevendor/core";
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import type { Address, PublicClient } from "viem";
import { usePublicClient } from "wagmi";

import type { ApiEscrow } from "@/lib/api";
import { deployment } from "@/lib/config";
import { isClaimable, type SellerEscrow } from "@/lib/sellerTasks";
import { useReader } from "@/lib/useReader";

/** How many recent deliveries the seller app reads. */
export const TRADES_SHOWN = 20;
/** How many recent protected payments the seller app reads. */
export const ESCROWS_SHOWN = 20;

export interface SellerData {
  address: Address;
  profile: VendorProfile;
  /** This seller's binding requests, newest first. */
  requests: BindingRequestView[];
  /** Recent co-signed deliveries, newest first; `null` while loading or after a failed read. */
  trades: TradeView[] | null;
  tradesError: boolean;
  /** Recent ProtectedPay escrows, newest first; empty where ProtectedPay isn't set up, `null` while loading. */
  escrows: SellerEscrow[] | null;
  escrowsError: boolean;
  /** Re-reads the profile, requests, deliveries and payments after a write. */
  refresh: () => void;
}

const SellerContext = createContext<SellerData | null>(null);

export function useSeller(): SellerData {
  const value = useContext(SellerContext);
  if (!value) throw new Error("useSeller must be used inside the seller app");
  return value;
}

export function SellerProvider({ value, children }: { value: SellerData; children: ReactNode }) {
  return <SellerContext.Provider value={value}>{children}</SellerContext.Provider>;
}

/**
 * The seller's escrows from the API. Whether one can be claimed is judged by the latest block's
 * time rather than this device's clock, so the button only shows once the contract will accept it.
 */
async function loadEscrows(address: Address, client: PublicClient | undefined): Promise<SellerEscrow[]> {
  const [response, block] = await Promise.all([
    fetch(`/api/escrow?vendor=${address}&limit=${ESCROWS_SHOWN}`),
    client?.getBlock().catch(() => null),
  ]);
  if (!response.ok) throw new Error(`Escrow read failed with ${response.status}`);
  const { escrows } = (await response.json()) as { escrows: ApiEscrow[] };
  const chainNow = block ? Number(block.timestamp) : Math.floor(Date.now() / 1000);
  return escrows.map((e) => ({ ...e, claimable: isClaimable(e, chainNow) }));
}

/** Reads the seller's profile, requests, deliveries and payments once for every screen of the seller app. */
export function useSellerQueries(address: Address) {
  const { reader } = useReader();
  const publicClient = usePublicClient() as PublicClient | undefined;
  const queryClient = useQueryClient();
  const protectedPay = Boolean(deployment?.protectedPay);

  const vendor = useQuery({
    queryKey: ["vendor", address],
    queryFn: () => reader!.loadVendor(address),
    enabled: reader !== null,
  });
  const registered = Boolean(vendor.data);
  const requests = useQuery({
    queryKey: ["requests", address],
    queryFn: async () => (await reader!.loadRequests()).filter((r) => r.vendor.toLowerCase() === address.toLowerCase()),
    enabled: reader !== null && registered,
  });
  const trades = useQuery({
    queryKey: ["trades", address],
    queryFn: () => reader!.loadTrades(address, TRADES_SHOWN),
    enabled: reader !== null && registered,
  });
  const escrows = useQuery({
    queryKey: ["escrows", address],
    queryFn: () => loadEscrows(address, publicClient),
    enabled: protectedPay && registered,
  });

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["vendor", address] });
    void queryClient.invalidateQueries({ queryKey: ["requests", address] });
    void queryClient.invalidateQueries({ queryKey: ["trades", address] });
    void queryClient.invalidateQueries({ queryKey: ["escrows", address] });
  }, [queryClient, address]);

  const data = useMemo<SellerData | null>(
    () =>
      vendor.data
        ? {
            address,
            profile: vendor.data,
            requests: requests.data ?? [],
            trades: trades.data ?? null,
            tradesError: trades.isError,
            escrows: protectedPay ? (escrows.data ?? null) : [],
            escrowsError: escrows.isError,
            refresh,
          }
        : null,
    [
      address,
      vendor.data,
      requests.data,
      trades.data,
      trades.isError,
      protectedPay,
      escrows.data,
      escrows.isError,
      refresh,
    ],
  );

  return { reader, vendor, requests, data, refresh };
}
