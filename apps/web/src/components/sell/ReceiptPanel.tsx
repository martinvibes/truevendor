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
  PROTECTED_CURRENCY,
  QUSDC_DECIMALS,
  receiptTypedData,
  shortenAddress,
  type CurrencyCode,
  type Receipt,
} from "@truevendor/core";
import { LoaderCircle, ReceiptText } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { bytesToHex, isAddressEqual, type Address } from "viem";
import { useSignTypedData } from "wagmi";

import { BrandIcon } from "@/components/BrandIcon";
import { CopyButton } from "@/components/CopyButton";
import { QieLogo } from "@/components/QieLogo";
import { deployment } from "@/lib/config";
import { ui } from "@/lib/ui";
import { useReader } from "@/lib/useReader";
import { describeError } from "@/lib/useSponsoredWrite";

import type { SentReceipt } from "./localStore";
import { SelectChevron } from "./PageHandle";

/** How long the buyer has to co-sign before the link stops working. */
const RECEIPT_VALID_DAYS = 14;
const LINK_BOX = "truncate rounded-[10px] border border-line bg-surface-2 px-3 py-2 font-mono text-[0.8rem] text-ink-soft";
const OPTION = "flex cursor-pointer items-start gap-3 rounded-[12px] border-[1.5px] px-3.5 py-3 has-[:focus-visible]:outline-2";
const OPTION_FOCUS = "has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-gold-3";
const INPUT_MARK = "pointer-events-none absolute top-1/2 -translate-y-1/2";

type Kind = "protected" | "plain";

interface Issued {
  link: string;
  summary: string;
  kind: Kind;
}

/**
 * Receipt links. A protected one asks the buyer to pay into ProtectedPay in QUSDC; confirming
 * delivery releases it to the seller and records the trade. A plain one records a sale paid
 * another way once the buyer co-signs. Nothing goes on-chain until the buyer acts, so a seller
 * can't inflate their record alone and a buyer can't invent a trade.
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
  const protectedPay = deployment?.protectedPay;
  const [kind, setKind] = useState<Kind>(protectedPay ? "protected" : "plain");
  const isProtected = kind === "protected" && protectedPay !== undefined;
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
    const amount = parseAmount(amountInput, isProtected ? QUSDC_DECIMALS : 2);
    const code = isProtected ? PROTECTED_CURRENCY : currency;
    if (!text) return setError("Describe what you sold, e.g. “2 Ankara gowns, size 12”.");
    if (!amount) {
      return setError(isProtected ? "Enter the price in QUSDC, e.g. 25.50." : "Enter the amount the buyer paid, e.g. 25,000.");
    }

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
        currency: encodeCurrency(code),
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
        ...(isProtected && protectedPay ? { protectedPay } : {}),
      });
      const link = `${window.location.origin}/r/${payload}`;
      setIssued({ link, summary: `${formatAmount(amount, code)} for “${text}” to ${buyer.label}`, kind });
      onIssued?.({
        orderHash: receipt.orderHash,
        description: text,
        amount: amount.toString(),
        currency: code,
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

  const shareText = !issued
    ? ""
    : issued.kind === "protected"
      ? `Pay for your order from ${qieName} with protection on TrueVendor: ${issued.link}`
      : `Please confirm you received your order from ${qieName} on TrueVendor: ${issued.link}`;

  function choose(next: Kind) {
    setKind(next);
    setError(null);
    setIssued(null);
  }

  return (
    <div>
      <form onSubmit={issue} className="panel space-y-4 p-4 sm:p-6" noValidate>
        {protectedPay && (
          <fieldset>
            <legend className={ui.label}>How they pay</legend>
            <div className="mt-2 grid gap-2">
              <KindOption
                kind="protected"
                current={kind}
                onChoose={choose}
                mark={<QieLogo name="qusdc" size={22} />}
                title="Protected payment"
                detail="They pay in QUSDC. You get it when they confirm."
              />
              <KindOption
                kind="plain"
                current={kind}
                onChoose={choose}
                mark={<ReceiptText className="size-[22px] text-ink-soft" aria-hidden />}
                title="Receipt only"
                detail="For a sale paid another way. Any currency."
              />
            </div>
          </fieldset>
        )}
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
            Their QIE ID or wallet. Only they can {isProtected ? "pay and confirm" : "co-sign"}.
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
        {isProtected ? (
          <div>
            <label htmlFor="amount" className={ui.label}>
              Price
            </label>
            <div className="relative mt-2">
              <QieLogo name="qusdc" size={22} className={`${INPUT_MARK} left-3`} />
              <input
                id="amount"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="25.00"
                inputMode="decimal"
                autoComplete="off"
                className={`${ui.input} num pr-20 pl-12`}
                required
              />
              <span className={`${INPUT_MARK} right-3.5 text-sm font-semibold text-ink-mute`} aria-hidden>
                {PROTECTED_CURRENCY}
              </span>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
            <div>
              <label htmlFor="amount" className={ui.label}>
                Amount paid
              </label>
              <div className="relative mt-2">
                <span className={`${INPUT_MARK} left-3.5 font-semibold text-ink-mute`} aria-hidden>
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
        )}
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
            <p className="font-semibold">{issued.kind === "protected" ? "Payment link ready" : "Receipt ready"}</p>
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

function KindOption({
  kind,
  current,
  onChoose,
  mark,
  title,
  detail,
}: {
  kind: Kind;
  current: Kind;
  onChoose: (kind: Kind) => void;
  mark: ReactNode;
  title: string;
  detail: string;
}) {
  const on = kind === current;
  return (
    <label
      className={`${OPTION} ${OPTION_FOCUS} ${on ? "border-gold-3 bg-gold-tint" : "border-line-strong hover:border-gold-3"}`}
    >
      <input
        type="radio"
        name="receipt-kind"
        value={kind}
        checked={on}
        onChange={() => onChoose(kind)}
        className="sr-only"
      />
      <span className="mt-0.5 shrink-0">{mark}</span>
      <span className="min-w-0">
        <span className="block font-semibold text-ink">{title}</span>
        <span className="mt-0.5 block text-sm text-ink-soft">{detail}</span>
      </span>
    </label>
  );
}
