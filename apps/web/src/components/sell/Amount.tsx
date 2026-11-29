import { formatAmount } from "@truevendor/core";

import { BrandIcon } from "@/components/BrandIcon";
import { QieLogo } from "@/components/QieLogo";

/** An amount as recorded, with the token's mark when it is one: QUSDC or USDT. */
export function Amount({ amount, currency, className = "" }: { amount: bigint; currency: string; className?: string }) {
  const mark =
    currency === "QUSDC" ? (
      <QieLogo name="qusdc" size={16} />
    ) : currency === "USDT" ? (
      <BrandIcon name="tether" size={16} />
    ) : null;
  return (
    <span className={`num inline-flex items-center gap-1.5 ${className}`}>
      {mark}
      {formatAmount(amount, currency)}
    </span>
  );
}
