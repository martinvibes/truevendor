"use client";

import { decodeReceiptOffer, explorerTxUrl, receiptTypedData, shortenAddress, tradeLogAbi } from "@truevendor/core";
import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { isAddressEqual, type Hex } from "viem";
import { usePublicClient, useSignTypedData, useWriteContract } from "wagmi";

import { WalletGate } from "@/components/wallet/WalletGate";
import type { ApiError } from "@/lib/api";
import { ui } from "@/lib/ui";
import { ActionError, describeError } from "@/lib/useSponsoredWrite";

/** Buyer side of a delivery receipt: co-sign, then TrueVendor records it and pays the gas. */
export function ConfirmDelivery({ payload, sellerName }: { payload: string; sellerName: string }) {
  const offer = useMemo(() => decodeReceiptOffer(payload), [payload]);
  const buyer = offer.receipt.buyer;

  return (
    <section className="space-y-4" aria-labelledby="confirm">
      <h2 id="confirm" className="wide text-xl font-bold text-ink-strong">
        Confirm with your wallet
      </h2>
      <WalletGate
        intro={
          <p className="measure">
            Connect wallet <span className="font-mono">{shortenAddress(buyer)}</span>. It&apos;s the only wallet that can
            confirm this delivery.
          </p>
        }
      >
        {(address) =>
          isAddressEqual(address, buyer) ? (
            <ConfirmButton payload={payload} sellerName={sellerName} />
          ) : (
            <p className={ui.error}>
              This receipt is for <span className="font-mono">{shortenAddress(buyer)}</span>, but you&apos;re connected as{" "}
              <span className="font-mono">{shortenAddress(address)}</span>. Switch accounts in your wallet.
            </p>
          )
        }
      </WalletGate>
    </section>
  );
}

function ConfirmButton({ payload, sellerName }: { payload: string; sellerName: string }) {
  const router = useRouter();
  const publicClient = usePublicClient();
  const { signTypedDataAsync } = useSignTypedData();
  const { writeContractAsync } = useWriteContract();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hash, setHash] = useState<Hex | null>(null);

  async function confirm() {
    if (!publicClient) return;
    setBusy(true);
    setError(null);
    try {
      const offer = decodeReceiptOffer(payload);
      const buyerSignature = await signTypedDataAsync(receiptTypedData(offer.chainId, offer.tradeLog, offer.receipt));
      const response = await fetch("/api/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload, buyerSignature }),
      });
      const body = (await response.json()) as { hash: Hex } | ApiError;

      let tx: Hex;
      if ("hash" in body) {
        tx = body.hash;
      } else if (body.error.code === "relay_disabled") {
        tx = await writeContractAsync({
          address: offer.tradeLog,
          abi: tradeLogAbi,
          functionName: "record",
          args: [offer.receipt, offer.vendorSignature, buyerSignature],
        });
      } else {
        throw new ActionError(body.error.message);
      }

      const receipt = await publicClient.waitForTransactionReceipt({ hash: tx });
      if (receipt.status !== "success") throw new ActionError("The transaction failed on-chain.");
      setHash(tx);
      router.refresh();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  if (hash) {
    return (
      <p className={ui.success} role="status">
        Confirmed. The delivery is now on {sellerName}&apos;s record.{" "}
        <a href={explorerTxUrl(hash)} className={ui.link}>
          View on QIE explorer
        </a>
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <button type="button" className={ui.primary} disabled={busy} onClick={confirm}>
        {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
        I received it. Confirm delivery
      </button>
      <p className={ui.hint}>Free. Your wallet asks you to sign; TrueVendor pays the network fee.</p>
      <p className={ui.hint}>Not received, or not what you ordered? Don&apos;t confirm. Talk to the seller first.</p>
      {error && <p className={ui.error}>{error}</p>}
    </div>
  );
}
