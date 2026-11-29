"use client";

import { PAYOUT_CHAIN_LABEL, type PayoutChain } from "@truevendor/core";
import { ArrowUpRight } from "lucide-react";

import { BrandIcon } from "@/components/BrandIcon";
import { CopyButton } from "@/components/CopyButton";
import { QieLogo } from "@/components/QieLogo";
import { QIE_WALLET_URL } from "@/lib/sellerTasks";
import { ui } from "@/lib/ui";

import { BankAccounts } from "./BankAccounts";
import { ScreenHeader } from "./PageHandle";
import { useSeller } from "./SellerContext";

const ROW = "grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1.5 px-4 py-3.5 sm:gap-x-4 sm:px-5";
const MARK_BOX =
  "row-span-2 grid size-11 place-items-center self-start rounded-[12px] border border-line bg-surface-2 sm:self-center";

function NetworkMark({ chain }: { chain: PayoutChain }) {
  if (chain === "evm") return <QieLogo name="qie" size={26} />;
  if (chain === "tron") {
    return (
      <span className="relative inline-block size-[26px]">
        <BrandIcon name="tron" size={26} />
        <span className="absolute -right-1.5 -bottom-1.5 grid size-[17px] place-items-center rounded-full bg-surface">
          <BrandIcon name="tether" size={14} label />
        </span>
      </span>
    );
  }
  return <BrandIcon name={chain} size={26} />;
}

/** The payout wallets read from the seller's QIE ID, then the bank accounts they published. */
export function PayoutsScreen() {
  const { profile } = useSeller();
  const { payouts, qieName, nameCurrent } = profile;

  return (
    <div className="space-y-6">
      <ScreenHeader title="Payouts">
        <a href={QIE_WALLET_URL} target="_blank" rel="noopener noreferrer" className={ui.secondarySm}>
          <QieLogo name="qie-wallet" size={18} />
          Edit in QIE Wallet
          <ArrowUpRight className="size-4" aria-hidden />
        </a>
      </ScreenHeader>

      {qieName && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-mute">
          Read live from
          <span className="inline-flex items-center gap-1.5 font-mono text-ink">
            <QieLogo name="qie-id" size={18} />
            {qieName}
          </span>
        </p>
      )}

      {!nameCurrent ? (
        <p className={ui.error}>Your QIE ID no longer points to this wallet, so buyers can&apos;t confirm these payouts.</p>
      ) : payouts.length === 0 ? (
        <p className="panel px-4 py-5 text-sm text-ink-soft">No payout wallets on your QIE ID yet. Add one in QIE Wallet.</p>
      ) : (
        <ul className="panel divide-y divide-line">
          {payouts.map((payout) => (
            <li key={`${payout.chain}:${payout.address}`} className={ROW}>
              <span className={MARK_BOX}>
                <NetworkMark chain={payout.chain} />
              </span>
              <p className="text-[0.82rem] font-semibold text-ink-soft">{PAYOUT_CHAIN_LABEL[payout.chain]}</p>
              <span className="justify-self-end sm:row-span-2">
                <CopyButton value={payout.address} />
              </span>
              <p className="addr col-span-2 text-[0.85rem] sm:col-span-1">{payout.address}</p>
            </li>
          ))}
        </ul>
      )}

      <BankAccounts />
    </div>
  );
}
