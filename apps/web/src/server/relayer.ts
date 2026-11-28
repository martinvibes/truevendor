import "server-only";

import { qieMainnet, tradeLogAbi, trueVendorRegistryAbi } from "@truevendor/core";
import { createWalletClient, fallback, http, type WalletClient } from "viem";

import { rpcUrls } from "@/lib/config";

import { relayerAccount } from "./secrets";

let wallet: WalletClient | null | undefined;

/** Wallet client for the gas-sponsoring account, or `null` when sponsorship is off. */
export function relayerWallet(): WalletClient | null {
  if (wallet === undefined) {
    const account = relayerAccount();
    wallet = account
      ? createWalletClient({
          account,
          chain: qieMainnet,
          transport: fallback(rpcUrls.map((url) => http(url, { timeout: 15_000 }))),
        })
      : null;
  }
  return wallet;
}

export const SPONSORED_ABI = [...trueVendorRegistryAbi, ...tradeLogAbi] as const;

