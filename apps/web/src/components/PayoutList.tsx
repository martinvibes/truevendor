import { Landmark } from "lucide-react";

import type { ApiPayeeAccount, ApiPayout } from "@/lib/api";

import { SELF_LISTED } from "./check/bank";
import { Masked } from "./check/Masked";
import { NETWORK_LABEL, NetworkMark } from "./check/networks";
import { CopyButton } from "./CopyButton";

/**
 * The only places a buyer should send money, read live from the seller's QIE ID: payout wallets,
 * then any bank accounts the seller published. Only the last four digits of an account are known,
 * so those rows have nothing to copy.
 */
export function PayoutList({
  payouts,
  qieName,
  accounts = [],
}: {
  payouts: ApiPayout[];
  qieName: string;
  accounts?: ApiPayeeAccount[];
}) {
  if (payouts.length === 0 && accounts.length === 0) {
    return (
      <p className="text-sm text-ink-soft">
        No payout addresses on {qieName}&apos;s QIE ID yet. Ask them to add one before you pay.
      </p>
    );
  }
  return (
    <>
      <ul className="divide-y divide-line">
        {payouts.map((payout) => {
          const network = NETWORK_LABEL[payout.chain];
          return (
            <li key={`${payout.chain}:${payout.address}`} className="flex items-center gap-3 py-3">
              <NetworkMark chain={payout.chain} />
              <div className="min-w-0 flex-1">
                <p className="label text-[0.72rem] leading-tight">{network}</p>
                <p className="addr mt-0.5 text-[0.84rem]">{payout.address}</p>
              </div>
              <CopyButton value={payout.address} label={`Copy ${network} address`} iconOnly />
            </li>
          );
        })}
        {accounts.map((account) => (
          <li key={account.subject} className="flex items-center gap-3 py-3">
            <span className="grid size-[22px] shrink-0 place-items-center rounded-[6px] border border-line bg-surface text-ink-soft">
              <Landmark className="size-3.5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="label text-[0.72rem] leading-tight">{account.bankName ?? "Bank account"}</p>
              <p className="addr mt-0.5 text-[0.84rem]">
                <Masked text={account.last4 ? `····${account.last4}` : account.display} />
              </p>
            </div>
          </li>
        ))}
      </ul>
      {accounts.length > 0 && <p className="border-t border-line py-2.5 text-[0.8rem] text-ink-mute">{SELF_LISTED}</p>}
    </>
  );
}
