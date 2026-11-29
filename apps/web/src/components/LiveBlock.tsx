"use client";

import { useBlockNumber } from "wagmi";

/** The latest QIE Mainnet block, so the footer's claim is checkable at a glance. */
export function LiveBlock() {
  const { data } = useBlockNumber({ watch: true, query: { refetchInterval: 15_000 } });
  if (data === undefined) return null;
  return <span className="num font-mono">Block {data.toLocaleString("en-US")}</span>;
}
