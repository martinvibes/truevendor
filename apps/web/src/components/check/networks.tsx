import type { PayoutChain } from "@truevendor/core";

import { BrandIcon } from "../BrandIcon";
import { QieLogo } from "../QieLogo";

/** Short names a market trader recognises. USDT on TRON is how most sellers take stablecoins. */
export const NETWORK_LABEL: Readonly<Record<PayoutChain, string>> = {
  evm: "QIE",
  tron: "USDT · TRON",
  bitcoin: "Bitcoin",
  solana: "Solana",
};

/** The mark for a payout network: QIE for EVM addresses, Tether with a TRON badge for TRC-20. */
export function NetworkMark({ chain, size = 22 }: { chain: PayoutChain; size?: number }) {
  switch (chain) {
    case "evm":
      // The QIE mark is drawn for white; give it a white disc so it reads on the navy counter too.
      return (
        <span
          className="grid shrink-0 place-items-center rounded-full border border-line bg-[#fff]"
          style={{ width: size, height: size }}
        >
          <QieLogo name="qie" size={Math.round(size * 0.82)} />
        </span>
      );
    case "tron":
      return (
        <span className="relative inline-block shrink-0" style={{ width: size, height: size }} aria-hidden="true">
          <BrandIcon name="tether" size={size} />
          <span className="absolute -right-1 -bottom-1 grid place-items-center rounded-full border border-line bg-surface p-[1px]">
            <BrandIcon name="tron" size={Math.round(size * 0.5)} />
          </span>
        </span>
      );
    case "bitcoin":
      return <BrandIcon name="bitcoin" size={size} className="shrink-0" />;
    case "solana":
      return <BrandIcon name="solana" size={size} className="shrink-0" />;
  }
}
