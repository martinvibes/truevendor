import "server-only";

import {
  decodeReceiptOffer,
  InvalidReceiptLinkError,
  receiptTypedData,
  tradeLogAbi,
  type ReceiptOffer,
  type TradeView,
} from "@truevendor/core";
import { isAddressEqual, type Hex } from "viem";

import { deployment } from "@/lib/config";

import { getReader, publicClient } from "./chain";

export type OfferCheck =
  | { ok: true; offer: ReceiptOffer; recorded: boolean }
  | { ok: false; reason: string };

/**
 * Decodes a receipt link and checks everything a buyer must be able to trust before signing:
 * it targets this deployment, has not expired, and carries a valid seller signature
 * (EOA or smart-contract wallet).
 */
export async function checkOffer(payload: string): Promise<OfferCheck> {
  if (!deployment) return { ok: false, reason: "TrueVendor isn't configured." };
  let offer: ReceiptOffer;
  try {
    offer = decodeReceiptOffer(payload);
  } catch (error) {
    return { ok: false, reason: error instanceof InvalidReceiptLinkError ? error.message : "Invalid receipt link." };
  }
  if (offer.chainId !== deployment.chainId || !isAddressEqual(offer.tradeLog, deployment.tradeLog)) {
    return { ok: false, reason: "This receipt was made for a different TrueVendor deployment." };
  }
  if (offer.receipt.deadline <= BigInt(Math.floor(Date.now() / 1000))) {
    return { ok: false, reason: "This receipt link has expired. Ask the seller for a new one." };
  }
  const typed = receiptTypedData(offer.chainId, offer.tradeLog, offer.receipt);
  const [validVendor, recorded] = await Promise.all([
    publicClient.verifyTypedData({
      ...typed,
      address: offer.receipt.vendor,
      signature: offer.vendorSignature,
    }),
    publicClient.readContract({
      address: deployment.tradeLog,
      abi: tradeLogAbi,
      functionName: "isOrderRecorded",
      args: [offer.receipt.vendor, offer.receipt.orderHash],
    }),
  ]);
  if (!validVendor) return { ok: false, reason: "The seller's signature on this receipt is invalid." };
  return { ok: true, offer, recorded };
}

/** The on-chain trade for a recorded receipt, with any dispute about it. */
export async function recordedTrade(offer: ReceiptOffer): Promise<TradeView> {
  // checkOffer has already pinned offer.tradeLog to this deployment's TradeLog.
  const tradeId = await publicClient.readContract({
    address: offer.tradeLog,
    abi: tradeLogAbi,
    functionName: "tradeIdOf",
    args: [offer.receipt.vendor, offer.receipt.orderHash],
  });
  return getReader().loadTrade(Number(tradeId));
}

export async function verifyBuyerSignature(offer: ReceiptOffer, signature: Hex): Promise<boolean> {
  return publicClient.verifyTypedData({
    ...receiptTypedData(offer.chainId, offer.tradeLog, offer.receipt),
    address: offer.receipt.buyer,
    signature,
  });
}
