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

import { BrandIcon } from "@/components/BrandIcon";
import { CopyButton } from "@/components/CopyButton";
import { deployment } from "@/lib/config";
import { ui } from "@/lib/ui";
import { useReader } from "@/lib/useReader";
import { describeError } from "@/lib/useSponsoredWrite";

import type { SentReceipt } from "./localStore";
import { SelectChevron } from "./PageHandle";

/** How long the buyer has to co-sign before the link stops working. */
const RECEIPT_VALID_DAYS = 14;
const LINK_BOX = "truncate rounded-[10px] border border-line bg-surface-2 px-3 py-2 font-mono text-[0.8rem] text-ink-soft";

interface Issued {
  link: string;
  summary: string;
}

/**
 * Delivery receipts: the seller signs what was sold, the buyer co-signs when it arrives, and
 * the pair is recorded on QIE Mainnet. Nothing goes on-chain until both have signed, so a
 * seller can't inflate their record alone and a buyer can't invent a trade.
 */
export function ReceiptPanel({
  vendor,
  qieName,
  onIssued,
}: {
  vendor: Address;
  qieName: string;
  onIssued?: (receipt: SentReceipt) => void;
}) {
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
      const link = `${window.location.origin}/r/${payload}`;
      setIssued({ link, summary: `${formatAmount(amount, currency)} for “${text}” to ${buyer.label}` });
      onIssued?.({
        orderHash: receipt.orderHash,
        description: text,
        amount: amount.toString(),
        currency,
        buyer: buyer.address,
        buyerLabel: buyer.label,
        link,
        createdAt: Math.floor(Date.now() / 1000),
        deadline: Number(receipt.deadline),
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
    ? `Please confirm you received your order from ${qieName} on TrueVendor: ${issued.link}`
    : "";

  return (
    <div>
      <form onSubmit={issue} className="panel space-y-4 p-4 sm:p-6" noValidate>
        <div>
          <label htmlFor="buyer" className={ui.label}>
            Buyer
          </label>
          <input
            id="buyer"
            value={buyerInput}
            onChange={(e) => setBuyerInput(e.target.value)}
            placeholder="tolu.qie or 0x…"
            aria-describedby="buyer-hint"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            className={`${ui.inputMono} mt-2`}
            required
          />
          <p id="buyer-hint" className={`${ui.hint} mt-1.5`}>
            Their QIE ID or wallet. Only they can co-sign.
          </p>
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
          <p id="description-hint" className={`${ui.hint} mt-1.5`}>
            Stays in the link, not on the chain.{" "}
            <span className="num">{MAX_DESCRIPTION_LENGTH - description.length}</span> characters left.
          </p>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
          <div>
            <label htmlFor="amount" className={ui.label}>
              Amount paid
            </label>
            <div className="relative mt-2">
              <span
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 font-semibold text-ink-mute"
                aria-hidden
              >
                {CURRENCIES[currency].symbol.trim()}
              </span>
              <input
                id="amount"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="25,000"
                inputMode="decimal"
                className={`${ui.input} num ${CURRENCIES[currency].symbol.trim().length > 2 ? "pl-16" : "pl-10"}`}
                required
              />
            </div>
          </div>
          <div>
            <label htmlFor="currency" className={ui.label}>
              Currency
            </label>
            <div className="relative mt-2">
              <select
                id="currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className={`${ui.select} pr-10`}
              >
                {Object.keys(CURRENCIES).map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
              <SelectChevron />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
          <button type="submit" className={ui.primary} disabled={busy}>
            {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
            Sign and create link
          </button>
          <p className={ui.hint}>Free. You only sign. The link works for {RECEIPT_VALID_DAYS} days.</p>
        </div>
        {error && <p className={ui.error}>{error}</p>}
      </form>

      <div aria-live="polite" className="[&:not(:empty)]:mt-5">
        {issued && (
          <div className="panel-strong animate-rise space-y-3 p-4 sm:p-5" role="status">
            <p className="font-semibold">Receipt ready</p>
            <p className="text-sm text-ink-soft">{issued.summary}</p>
            <p className={LINK_BOX}>
              {issued.link}
            </p>
            <div className="flex flex-wrap gap-2">
              <CopyButton value={issued.link} label="Copy link" />
              <a
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={ui.secondarySm}
              >
                <BrandIcon name="whatsapp" size={16} />
                Send on WhatsApp
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
