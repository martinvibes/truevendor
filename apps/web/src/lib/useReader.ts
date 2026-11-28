"use client";

import { QieIdClient, TrueVendorReader } from "@truevendor/core";
import { useMemo } from "react";
import type { PublicClient } from "viem";
import { usePublicClient } from "wagmi";

import { deployment } from "./config";

/** Chain readers bound to the browser's RPC connection. */
export function useReader(): { reader: TrueVendorReader | null; qieId: QieIdClient | null } {
  const publicClient = usePublicClient() as PublicClient | undefined;
  return useMemo(() => {
    if (!publicClient) return { reader: null, qieId: null };
    const qieId = new QieIdClient(publicClient);
    return { reader: deployment ? new TrueVendorReader(publicClient, deployment, qieId) : null, qieId };
  }, [publicClient]);
}
