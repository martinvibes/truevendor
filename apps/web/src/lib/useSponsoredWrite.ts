"use client";

import {
  decodeReceiptOffer,
  erc20ErrorsAbi,
  erc2771ForwarderAbi,
  escrowId as escrowIdOf,
  forwardRequestTypedData,
  ProtectedPayReader,
  protectedPayAbi,
  QUSDC_ADDRESS,
  receiptTypedData,
  trueVendorRegistryAbi,
  type BankId,
  type QieQuote,
  type ReceiptOffer,
} from "@truevendor/core";
import { useCallback, useMemo } from "react";
import { BaseError, encodeFunctionData, erc20Abi, UserRejectedRequestError, type Address, type Hex } from "viem";
import { useAccount, usePublicClient, useSendTransaction, useSignTypedData, useWriteContract } from "wagmi";

import type { ApiError } from "./api";
import { deployment } from "./config";
import { revertReason } from "./contractErrors";

export class ActionError extends Error {}

/** Turns wallet and network failures into one sentence a seller can act on. */
export function describeError(error: unknown): string {
  if (error instanceof ActionError) return error.message;
  if (error instanceof BaseError && error.walk((e) => e instanceof UserRejectedRequestError)) {
    return "You cancelled in your wallet.";
  }
  const reverted = revertReason(error);
  if (reverted) return reverted.message;
  if (error instanceof BaseError) return error.shortMessage;
  return "Something went wrong. Try again.";
}

/**
 * Sends a registry or trade-log call with gas paid by TrueVendor: the user signs an ERC-2771
 * request, the relayer submits it. If sponsorship is unavailable, the wallet sends it directly.
 * Resolves once the transaction is mined.
 */
export function useSponsoredWrite() {
  const { address, chainId } = useAccount();
  const publicClient = usePublicClient();
  const { signTypedDataAsync } = useSignTypedData();
  const { sendTransactionAsync } = useSendTransaction();

  return useCallback(
    async (to: Address, data: Hex, gas = 400_000n): Promise<Hex> => {
      if (!deployment || !publicClient || !address) throw new ActionError("Connect your wallet first.");
      if (chainId !== deployment.chainId) throw new ActionError("Switch your wallet to QIE Mainnet first.");

      const nonce = await publicClient.readContract({
        address: deployment.forwarder,
        abi: erc2771ForwarderAbi,
        functionName: "nonces",
        args: [address],
      });
      const deadline = Math.floor(Date.now() / 1000) + 900;
      const signature = await signTypedDataAsync(
        forwardRequestTypedData(deployment.chainId, deployment.forwarder, {
          from: address,
          to,
          value: 0n,
          gas,
          nonce,
          deadline,
          data,
        }),
      );

      const response = await fetch("/api/relay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: address, to, gas: gas.toString(), deadline, data, signature }),
      });
      const body = (await response.json()) as { hash: Hex } | ApiError;

      let hash: Hex;
      if ("hash" in body) {
        hash = body.hash;
      } else if (body.error.code === "relay_disabled") {
        hash = await sendTransactionAsync({ to, data });
      } else {
        throw new ActionError(body.error.message);
      }

      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new ActionError("The transaction failed on-chain.");
      return hash;
    },
    [address, chainId, publicClient, signTypedDataAsync, sendTransactionAsync],
  );
}

/** ProtectedPay plus QUSDC's ERC-20 errors, so wallet-sent calls explain their failures. */
const PROTECTED_PAY_ABI = [...protectedPayAbi, ...erc20ErrorsAbi] as const;

/** Inner-call gas for sponsored ProtectedPay requests (measured, with headroom for 280-char text). */
const GAS = { fund: 500_000n, text: 400_000n, settle: 250_000n } as const;

/** Why a native-QIE payment isn't possible right now, in words a buyer can act on. */
function quoteProblem(quote: QieQuote): string {
  if (!quote.priceFresh) return "The QIE price feed is out of date, so paying in QIE is paused. Pay in QUSDC instead.";
  if (quote.qieIn === 0n) return "QIEDEX can't fill this amount right now. Pay in QUSDC instead.";
  return "QIEDEX is charging more than the fair QIE price for this order. Pay in QUSDC instead.";
}

/**
 * ProtectedPay for the connected wallet. Buyer: `payWithQusdc` (one approval the buyer pays gas
 * for, since QUSDC has no permit, then a sponsored `fund`), `payWithQie` (a wallet transaction
 * with QIE as value, never sponsored), `confirmDelivery` (sign only; TrueVendor submits it) and
 * `openDispute`. Seller: `respond`, `refund` and `claim`. All resolve once mined. `null` when
 * this deployment has no ProtectedPay.
 */
export function useProtectedPay() {
  const { address, chainId } = useAccount();
  const publicClient = usePublicClient();
  const sponsored = useSponsoredWrite();
  const { signTypedDataAsync } = useSignTypedData();
  const { writeContractAsync } = useWriteContract();
  const protectedPay = deployment?.protectedPay;

  return useMemo(() => {
    if (!protectedPay || !deployment) return null;
    const chain = deployment.chainId;

    const ready = () => {
      if (!publicClient || !address) throw new ActionError("Connect your wallet first.");
      if (chainId !== chain) throw new ActionError("Switch your wallet to QIE Mainnet first.");
      return { publicClient, address };
    };
    const mined = async (hash: Hex) => {
      const receipt = await ready().publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new ActionError("The transaction failed on-chain.");
      return hash;
    };
    const checkBuyer = (offer: ReceiptOffer) => {
      const { address: account } = ready();
      if (offer.protectedPay?.toLowerCase() !== protectedPay.toLowerCase()) {
        throw new ActionError("This payment link was made for a different ProtectedPay contract.");
      }
      if (offer.receipt.buyer.toLowerCase() !== account.toLowerCase()) {
        throw new ActionError("Connect the wallet this payment link was made for.");
      }
    };
    const call = (data: Hex, gas: bigint) => sponsored(protectedPay, data, gas);

    const reader = publicClient ? new ProtectedPayReader(publicClient, protectedPay) : null;

    /** The wallet's QUSDC balance and what ProtectedPay may pull from it. */
    const qusdcStatus = async () => {
      const { publicClient: client, address: account } = ready();
      const [balance, allowance] = await Promise.all([
        client.readContract({ address: QUSDC_ADDRESS, abi: erc20Abi, functionName: "balanceOf", args: [account] }),
        client.readContract({
          address: QUSDC_ADDRESS,
          abi: erc20Abi,
          functionName: "allowance",
          args: [account, protectedPay],
        }),
      ]);
      return { balance, allowance };
    };

    /** Wallet transaction (QUSDC has no permit). Approves exactly `amount`. */
    const approveQusdc = async (amount: bigint) => {
      ready();
      return mined(
        await writeContractAsync({
          address: QUSDC_ADDRESS,
          abi: erc20Abi,
          functionName: "approve",
          args: [protectedPay, amount],
        }),
      );
    };

    /** Pays a protected offer in QUSDC: approves first if needed, then funds with sponsored gas. */
    const payWithQusdc = async (offer: ReceiptOffer) => {
      checkBuyer(offer);
      const { balance, allowance } = await qusdcStatus();
      if (balance < offer.receipt.amount) {
        throw new ActionError("Your wallet doesn't hold enough QUSDC for this order.");
      }
      if (allowance < offer.receipt.amount) await approveQusdc(offer.receipt.amount);
      const data = encodeFunctionData({
        abi: protectedPayAbi,
        functionName: "fund",
        args: [offer.receipt, offer.vendorSignature],
      });
      const hash = await call(data, GAS.fund);
      return { hash, escrowId: escrowIdOf(offer.receipt.vendor, offer.receipt.orderHash) };
    };

    /** Native QIE → QUSDC on QIEDEX, bounded by the QIE/USD oracle. */
    const quoteQie = async (amount: bigint) => {
      if (!reader) throw new ActionError("Connect your wallet first.");
      return reader.quoteQie(amount);
    };

    /**
     * Pays a protected offer with native QIE (wallet transaction; the buyer pays gas). Sends
     * `value` (default: a fresh quote's `suggestedValue`); whatever the swap doesn't use is refunded.
     */
    const payWithQie = async (offer: ReceiptOffer, value?: bigint) => {
      checkBuyer(offer);
      let sent = value;
      if (sent === undefined) {
        const quote = await quoteQie(offer.receipt.amount);
        if (!quote.payable) throw new ActionError(quoteProblem(quote));
        sent = quote.suggestedValue;
      }
      const hash = await writeContractAsync({
        address: protectedPay,
        abi: PROTECTED_PAY_ABI,
        functionName: "fundWithQie",
        args: [offer.receipt, offer.vendorSignature],
        value: sent,
      });
      await mined(hash);
      return { hash, escrowId: escrowIdOf(offer.receipt.vendor, offer.receipt.orderHash) };
    };

    /**
     * Buyer: signs the receipt, and TrueVendor submits `confirmDelivery` and pays its gas,
     * releasing the payment to the seller and recording the trade. Falls back to the wallet.
     */
    const confirmDelivery = async (payload: string) => {
      const offer = decodeReceiptOffer(payload);
      checkBuyer(offer);
      const buyerSignature = await signTypedDataAsync(receiptTypedData(offer.chainId, offer.tradeLog, offer.receipt));
      const response = await fetch("/api/escrow/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload, buyerSignature }),
      });
      const body = (await response.json()) as { hash: Hex; escrowId: Hex } | ApiError;
      if ("hash" in body) return mined(body.hash);
      if (body.error.code !== "relay_disabled") throw new ActionError(body.error.message);
      return mined(
        await writeContractAsync({
          address: protectedPay,
          abi: PROTECTED_PAY_ABI,
          functionName: "confirmDelivery",
          args: [escrowIdOf(offer.receipt.vendor, offer.receipt.orderHash), offer.vendorSignature, buyerSignature],
        }),
      );
    };

    return {
      address: protectedPay,
      reader,
      qusdcStatus,
      approveQusdc,
      quoteQie,
      payWithQusdc,
      payWithQie,
      confirmDelivery,
      /** Buyer, before `releaseAfter`: freezes the payment. Sponsored. */
      openDispute: (escrowId: Hex, reason: string) =>
        call(encodeFunctionData({ abi: protectedPayAbi, functionName: "openDispute", args: [escrowId, reason] }), GAS.text),
      /** Seller: public reply to an open dispute. Sponsored. */
      respond: (escrowId: Hex, response: string) =>
        call(encodeFunctionData({ abi: protectedPayAbi, functionName: "respond", args: [escrowId, response] }), GAS.text),
      /** Seller: returns the full payment to the buyer. Sponsored. */
      refund: (escrowId: Hex) =>
        call(encodeFunctionData({ abi: protectedPayAbi, functionName: "refund", args: [escrowId] }), GAS.settle),
      /** Anyone, from `releaseAfter`: pays a silent buyer's escrow to the seller. Sponsored. */
      claim: (escrowId: Hex) =>
        call(encodeFunctionData({ abi: protectedPayAbi, functionName: "claim", args: [escrowId] }), GAS.settle),
    };
  }, [protectedPay, publicClient, address, chainId, sponsored, signTypedDataAsync, writeContractAsync]);
}

export type ProtectedPayActions = NonNullable<ReturnType<typeof useProtectedPay>>;

/** What `/api/bank-account` returns: the private subject and the label to publish with it. */
export interface PreparedPayeeAccount {
  subject: Hex;
  /** e.g. "GTBank ····6789". */
  display: string;
  bank: BankId | null;
}

/** Inner-call gas for the registry's payee-account calls (measured at most ~145k). */
const PAYEE_GAS = 250_000n;

/**
 * The connected seller's bank accounts. `add` sends the number to TrueVendor once to get its
 * private subject and masked label (the number itself never goes on-chain), then publishes them
 * with a sponsored `addPayeeAccount`. `remove` takes the subject from `ApiPayeeAccount`. Both
 * resolve once mined. `null` when this deployment isn't configured.
 */
export function usePayeeAccounts() {
  const send = useSponsoredWrite();

  return useMemo(() => {
    if (!deployment) return null;
    const registry = deployment.registry;

    /** Subject and label for an account number, without publishing anything. */
    const prepare = async (account: string, bank?: string): Promise<PreparedPayeeAccount> => {
      const response = await fetch("/api/bank-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account, bank: bank || undefined }),
      });
      const body = (await response.json()) as PreparedPayeeAccount | ApiError;
      if ("error" in body) throw new ActionError(body.error.message);
      return body;
    };

    const add = async (account: string, bank?: string): Promise<PreparedPayeeAccount & { hash: Hex }> => {
      const prepared = await prepare(account, bank);
      const data = encodeFunctionData({
        abi: trueVendorRegistryAbi,
        functionName: "addPayeeAccount",
        args: [prepared.subject, prepared.display],
      });
      return { ...prepared, hash: await send(registry, data, PAYEE_GAS) };
    };

    const remove = (subject: Hex): Promise<Hex> =>
      send(
        registry,
        encodeFunctionData({ abi: trueVendorRegistryAbi, functionName: "removePayeeAccount", args: [subject] }),
        PAYEE_GAS,
      );

    return { prepare, add, remove };
  }, [send]);
}

export type PayeeAccountActions = NonNullable<ReturnType<typeof usePayeeAccounts>>;
