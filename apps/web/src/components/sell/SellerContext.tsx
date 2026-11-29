"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { BindingRequestView, TradeView, VendorProfile } from "@truevendor/core";
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import type { Address } from "viem";

import { useReader } from "@/lib/useReader";

/** How many recent deliveries the seller app reads. */
export const TRADES_SHOWN = 20;

export interface SellerData {
  address: Address;
  profile: VendorProfile;
  /** This seller's binding requests, newest first. */
  requests: BindingRequestView[];
  /** Recent co-signed deliveries, newest first; `null` while loading or after a failed read. */
  trades: TradeView[] | null;
  tradesError: boolean;
  /** Re-reads the profile, requests and deliveries after a write. */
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

/** Reads the seller's profile, requests and deliveries once for every screen of the seller app. */
export function useSellerQueries(address: Address) {
  const { reader } = useReader();
  const queryClient = useQueryClient();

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

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["vendor", address] });
    void queryClient.invalidateQueries({ queryKey: ["requests", address] });
    void queryClient.invalidateQueries({ queryKey: ["trades", address] });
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
            refresh,
          }
        : null,
    [address, vendor.data, requests.data, trades.data, trades.isError, refresh],
  );

  return { reader, vendor, requests, data, refresh };
}
