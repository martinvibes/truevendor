"use client";

import { decodeReceiptOffer, explorerTxUrl, receiptTypedData, shortenAddress, tradeLogAbi } from "@truevendor/core";
import { Check, LoaderCircle } from "lucide-react";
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
    <section className="panel-strong space-y-4 p-5 sm:p-6" aria-labelledby="confirm">
      <h2 id="confirm" className="display text-xl">
        Confirm delivery
      </h2>
      <WalletGate
        intro={
          <p className="text-ink-soft">
            Connect <span className="font-mono text-ink">{shortenAddress(buyer)}</span>, the only wallet that can confirm
            this.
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
      <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-ink-soft">
        <span className="chip chip-ok">
          <Check className="size-3.5" aria-hidden strokeWidth={3} />
          Co-signed
        </span>
        <span>On {sellerName}&apos;s record.</span>
        <a href={explorerTxUrl(hash)} className={ui.link}>
          View on QIE explorer
        </a>
      </p>
    );
  }

  return (
    <div className="space-y-4" aria-live="polite">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
        <button type="button" className={ui.primary} disabled={busy} onClick={confirm}>
          {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Confirm delivery
        </button>
        <p className="text-sm font-medium text-ink">Free. You only sign.</p>
      </div>
      <p className="text-sm text-ink-soft">Not received, or not what you ordered? Don&apos;t confirm. Talk to the seller first.</p>
      {error && <p className={ui.error}>{error}</p>}
    </div>
  );
}
