"use client";

import { erc2771ForwarderAbi, forwardRequestTypedData } from "@truevendor/core";
import { useCallback } from "react";
import { BaseError, UserRejectedRequestError, type Address, type Hex } from "viem";
import { useAccount, usePublicClient, useSendTransaction, useSignTypedData } from "wagmi";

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
