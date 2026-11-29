import "server-only";

import { erc20ErrorsAbi, protectedPayAbi, qieMainnet, tradeLogAbi, trueVendorRegistryAbi } from "@truevendor/core";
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

/** Each sponsored contract's own ABI. Calls are decoded against the target's ABI only. */
export const SPONSORED_ABIS = {
  registry: trueVendorRegistryAbi,
  tradeLog: tradeLogAbi,
  protectedPay: protectedPayAbi,
} as const;

/**
 * Every ABI a sponsored call touches, so a revert decodes whichever contract raised it: the
 * registry checks behind TradeLog and ProtectedPay, and QUSDC's ERC-20 errors behind `fund`.
 */
export const SPONSORED_ABI = [...trueVendorRegistryAbi, ...tradeLogAbi, ...protectedPayAbi, ...erc20ErrorsAbi] as const;

