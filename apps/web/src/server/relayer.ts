import "server-only";

import { qieMainnet, tradeLogAbi, trueVendorRegistryAbi } from "@truevendor/core";
import {
  BaseError,
  ContractFunctionRevertedError,
  createWalletClient,
  fallback,
  http,
  type Hex,
  type WalletClient,
} from "viem";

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

/** Contract errors written for the people who trigger them. */
const FRIENDLY_ERRORS: Record<string, string> = {
  NameNotOwned: "That QIE ID doesn't point to your wallet. Update its EVM address in the QIE app first.",
  InvalidQieName: "That isn't a valid QIE ID.",
  NotRegistered: "Register your QIE ID with TrueVendor first.",
  InvalidHandle: "That username isn't valid for this platform.",
  InvalidSubject: "That channel couldn't be read. Try again.",
  SubjectBoundToOtherVendor: "Another verified seller already holds this page.",
  RequestNotPending: "This request was already decided.",
  NotRequestOwner: "Only the seller who made this request can cancel it.",
  RequestAlreadyPending: "This page is already waiting for review.",
  BindingNotActive: "This page isn't verified any more.",
  NotAuthorizedToRevoke: "You can't remove this page.",
  ReasonTooLong: "Keep the reason under 280 characters.",
  ReceiptExpired: "This receipt link has expired. Ask the seller for a new one.",
  VendorNotRegistered: "The seller isn't registered on TrueVendor.",
  SelfTrade: "Seller and buyer can't be the same wallet.",
  InvalidVendorSignature: "The seller's signature on this receipt is invalid.",
  InvalidBuyerSignature: "Your signature doesn't match the buyer on this receipt.",
  OrderAlreadyRecorded: "This delivery is already recorded.",
  NotBuyer: "Only the buyer can do this.",
  NotVendor: "Only the seller can do this.",
  DisputeWindowClosed: "Disputes close 60 days after delivery.",
  DisputeAlreadyOpened: "A dispute is already open for this delivery.",
  NoOpenDispute: "There is no open dispute to withdraw.",
  TextTooLong: "Keep it under 280 characters.",
};

export const SPONSORED_ABI = [...trueVendorRegistryAbi, ...tradeLogAbi] as const;

/** Extracts the contract error name from a viem error, if there is one. */
export function revertReason(error: unknown): { name: string; message: string } | null {
  if (!(error instanceof BaseError)) return null;
  const reverted = error.walk((e) => e instanceof ContractFunctionRevertedError);
  if (reverted instanceof ContractFunctionRevertedError) {
    const name = reverted.data?.errorName ?? reverted.reason ?? "Reverted";
    return { name, message: FRIENDLY_ERRORS[name] ?? `The transaction would fail (${name}).` };
  }
  return null;
}

export type { Hex };
