"use client";

import {
  CURRENCIES,
  encodeCurrency,
  encodeReceiptOffer,
  formatAmount,
  MAX_DESCRIPTION_LENGTH,
  normalizeQieName,
  orderHash,
  parseAmount,
  parseEvmAddress,
  receiptTypedData,
  shortenAddress,
  type CurrencyCode,
  type Receipt,
} from "@truevendor/core";
import { LoaderCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { bytesToHex, isAddressEqual, type Address } from "viem";
import { useSignTypedData } from "wagmi";

import { CopyButton } from "@/components/CopyButton";
import { deployment } from "@/lib/config";
import { ui } from "@/lib/ui";
import { useReader } from "@/lib/useReader";
import { describeError } from "@/lib/useSponsoredWrite";

/** How long the buyer has to co-sign before the link stops working. */
const RECEIPT_VALID_DAYS = 14;

interface Issued {
  link: string;
  summary: string;
}

/**
 * Delivery receipts: the seller signs what was sold, the buyer co-signs when it arrives, and
 * the pair is recorded on QIE Mainnet. Nothing goes on-chain until both have signed, so a
 * seller can't inflate their record alone and a buyer can't invent a trade.
 */
export function ReceiptPanel({ vendor, qieName }: { vendor: Address; qieName: string }) {
  const { qieId } = useReader();
  const { signTypedDataAsync } = useSignTypedData();
  const [buyerInput, setBuyerInput] = useState("");
  const [description, setDescription] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>("NGN");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<Issued | null>(null);

  async function resolveBuyer(): Promise<{ address: Address; label: string } | string> {
    const raw = buyerInput.trim();
    const direct = parseEvmAddress(raw);
    if (direct) return { address: direct, label: shortenAddress(direct) };
    const name = normalizeQieName(raw.toLowerCase().endsWith(".qie") ? raw : `${raw}.qie`);
    if (!name || !qieId) return "Enter the buyer's QIE ID (like tolu.qie) or their QIE wallet address.";
    const address = await qieId.resolveAddress(name);
    return address ? { address, label: name } : `${name} doesn't point to a wallet yet. Ask the buyer for their address.`;
  }

  async function issue(event: FormEvent) {
    event.preventDefault();
    if (!deployment) return;
    setError(null);
    setIssued(null);

    const text = description.trim();
    const amount = parseAmount(amountInput);
    if (!text) return setError("Describe what you sold, e.g. “2 Ankara gowns, size 12”.");
    if (!amount) return setError("Enter the amount the buyer paid, e.g. 25,000.");

    setBusy(true);
    try {
      const buyer = await resolveBuyer();
      if (typeof buyer === "string") return setError(buyer);
      if (isAddressEqual(buyer.address, vendor)) return setError("The buyer has to be someone other than you.");

      const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
      const receipt: Receipt = {
        vendor,
        buyer: buyer.address,
        orderHash: orderHash(text, salt),
        amount,
        currency: encodeCurrency(currency),
        deadline: BigInt(Math.floor(Date.now() / 1000) + RECEIPT_VALID_DAYS * 86_400),
      };
      const vendorSignature = await signTypedDataAsync(
        receiptTypedData(deployment.chainId, deployment.tradeLog, receipt),
      );
      const payload = encodeReceiptOffer({
        chainId: deployment.chainId,
        tradeLog: deployment.tradeLog,
        receipt,
        description: text,
        salt,
        vendorSignature,
      });
      setIssued({
        link: `${window.location.origin}/r/${payload}`,
        summary: `${formatAmount(amount, currency)} for “${text}” to ${buyer.label}`,
      });
      setDescription("");
      setAmountInput("");
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const shareText = issued
    ? `Hi! Please confirm you received your order from ${qieName} on TrueVendor: ${issued.link}`
    : "";

  return (
    <section className="space-y-5" aria-labelledby="receipts">
      <div className="space-y-2">
        <h2 id="receipts" className={ui.sectionTitle}>
          Delivery receipts
        </h2>
        <p className="measure">
          After a delivery, send the buyer a receipt to confirm. Each one they sign adds a co-signed delivery to your
          public record.
        </p>
      </div>

      <form onSubmit={issue} className="space-y-4 rounded-2xl border-2 border-rule p-4 sm:p-6" noValidate>
        <div>
          <label htmlFor="buyer" className={ui.label}>
            Buyer
          </label>
          <p id="buyer-hint" className={`${ui.hint} mt-1`}>
            Their QIE ID or QIE wallet address. Only they can confirm it.
          </p>
          <input
            id="buyer"
            value={buyerInput}
            onChange={(e) => setBuyerInput(e.target.value)}
            placeholder="tolu.qie"
            aria-describedby="buyer-hint"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            className={`${ui.input} mt-2`}
            required
          />
        </div>
        <div>
          <label htmlFor="description" className={ui.label}>
            What you sold
          </label>
          <input
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value.slice(0, MAX_DESCRIPTION_LENGTH))}
            placeholder="2 Ankara gowns, size 12"
            aria-describedby="description-hint"
            className={`${ui.input} mt-2`}
            required
          />
          <p id="description-hint" className={`${ui.hint} mt-1`}>
            Stays in the link, not on the blockchain. {MAX_DESCRIPTION_LENGTH - description.length} characters left.
          </p>
        </div>
        <div className="grid grid-cols-[1fr_8rem] gap-3">
          <div>
            <label htmlFor="amount" className={ui.label}>
              Amount paid
            </label>
            <input
              id="amount"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="25,000"
              inputMode="decimal"
              className={`${ui.input} mt-2`}
              required
            />
          </div>
          <div>
            <label htmlFor="currency" className={ui.label}>
              Currency
            </label>
            <select
              id="currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className={`${ui.select} mt-2`}
            >
              {Object.keys(CURRENCIES).map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button type="submit" className={ui.primary} disabled={busy}>
          {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Sign and create link
        </button>
        <p className={ui.hint}>Signing is free and sends nothing on-chain. The link works for {RECEIPT_VALID_DAYS} days.</p>
        {error && <p className={ui.error}>{error}</p>}
      </form>

      {issued && (
        <div className={`${ui.success} space-y-3`} role="status">
          <p>
            Receipt ready: {issued.summary}. Send the link to the buyer. It&apos;s recorded once they confirm.
          </p>
          <p className="truncate font-mono text-sm text-thread">{issued.link}</p>
          <div className="flex flex-wrap gap-2">
            <CopyButton value={issued.link} label="Copy link" />
            <a
              href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center rounded-md border border-rule px-2.5 py-1.5 text-sm font-medium text-ink hover:border-ink"
            >
              Send on WhatsApp
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
