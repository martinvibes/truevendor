import type { Signal } from "@truevendor/core";

import { CheckRow, type TickTone } from "./check/Tick";

const TONE: Record<Signal["tone"], TickTone> = {
  positive: "yes",
  neutral: "info",
  caution: "partial",
  danger: "no",
};

/** What the chain says about a seller, as checklist rows. */
export function SignalList({ signals }: { signals: Signal[] }) {
  if (signals.length === 0) return null;
  return (
    <ul className="grid gap-3">
      {signals.map((signal) => (
        <CheckRow key={signal.label} tone={TONE[signal.tone]}>
          {signal.label}
        </CheckRow>
      ))}
    </ul>
  );
}
