import { QUSDC_DECIMALS } from "@truevendor/core";
import { formatUnits } from "viem";

/** "25.00" for 25 QUSDC (6-decimal units); more places only when they carry value. */
export function qusdcText(amount: bigint): string {
  return Number(formatUnits(amount, QUSDC_DECIMALS)).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: QUSDC_DECIMALS,
  });
}

/** "151.36" for native QIE in wei, rounded to two places for reading (never for sending). */
export function qieText(wei: bigint): string {
  return Number(formatUnits(wei, 18)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
