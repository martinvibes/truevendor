import type { PayoutChain } from "@truevendor/core";

import { BrandIcon } from "@/components/BrandIcon";
import { CopyButton } from "@/components/CopyButton";
import { QieLogo } from "@/components/QieLogo";
import type { ApiPayout } from "@/lib/api";

const NETWORK: Record<PayoutChain, string> = {
  evm: "QIE",
  tron: "USDT · TRON",
  bitcoin: "Bitcoin",
  solana: "Solana",
};

/** The network's mark: QIE for QIE/EVM addresses, Tether over TRON for USDT-TRC20. A tile beside the row on wider
 * screens; inline beside the label on phones, so the address keeps the full width. */
function NetworkMark({ chain, inline = false }: { chain: PayoutChain; inline?: boolean }) {
  if (inline) {
    return (
      <span className="inline-flex items-center gap-1 sm:hidden">
        {chain === "evm" ? <QieLogo name="qie" size={16} /> : <BrandIcon name={chain === "tron" ? "tether" : chain} size={15} />}
        {chain === "tron" && <BrandIcon name="tron" size={14} />}
      </span>
    );
  }
  if (chain === "evm") {
    return (
      <span className="hidden shrink-0 sm:block">
        <QieLogo name="qie" size={40} className="rounded-[12px]!" />
      </span>
    );
  }
  const tile = "relative hidden size-10 shrink-0 place-items-center rounded-[12px] border border-line bg-surface-2 sm:grid";
  return (
    <span className={tile}>
      <BrandIcon name={chain === "tron" ? "tether" : chain} size={21} />
      {chain === "tron" && (
        <span className="absolute -right-1.5 -bottom-1.5 grid size-5 place-items-center rounded-full border border-line bg-surface">
          <BrandIcon name="tron" size={13} />
        </span>
      )}
    </span>
  );
}

/** The only places a buyer should send money, read live from the seller's QIE ID. */
export function PayHere({ payouts, qieName }: { payouts: ApiPayout[]; qieName: string }) {
  return (
    <section className="panel border-match/40 px-4 pt-4 pb-1.5 sm:px-5" aria-labelledby="pay">
      <div className="flex items-center justify-between gap-3">
        <h2 id="pay" className="display text-lg">
          Pay only here
        </h2>
        <span className="label inline-flex min-w-0 items-center gap-1.5">
          <QieLogo name="qie-id" size={16} />
          <span className="truncate">from {qieName}</span>
        </span>
      </div>
      {payouts.length === 0 ? (
        <p className="py-3.5 text-ink-soft">No payout addresses on their QIE ID yet. Ask them to add one.</p>
      ) : (
        <ul className="mt-1.5 divide-y divide-line">
          {payouts.map((payout) => (
            <li key={`${payout.chain}:${payout.address}`} className="flex gap-3.5 py-3">
              <NetworkMark chain={payout.chain} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3">
                  <p className="label inline-flex items-center gap-1.5">
                    <NetworkMark chain={payout.chain} inline />
                    {NETWORK[payout.chain]}
                  </p>
                  <CopyButton value={payout.address} />
                </div>
                <p className="addr mt-1 text-[0.74rem]! sm:text-[0.8rem]!">{payout.address}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
