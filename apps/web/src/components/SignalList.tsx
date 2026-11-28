import type { Signal } from "@truevendor/core";
import { Check, Circle, OctagonAlert, TriangleAlert } from "lucide-react";

const ICONS = {
  positive: { Icon: Check, className: "text-positive" },
  neutral: { Icon: Circle, className: "text-thread" },
  caution: { Icon: TriangleAlert, className: "text-caution" },
  danger: { Icon: OctagonAlert, className: "text-danger" },
} as const;

export function SignalList({ signals }: { signals: Signal[] }) {
  if (signals.length === 0) return null;
  return (
    <ul className="space-y-2.5">
      {signals.map((signal) => {
        const { Icon, className } = ICONS[signal.tone];
        return (
          <li key={signal.label} className="flex gap-3">
            <Icon className={`mt-0.5 size-5 shrink-0 ${className}`} aria-hidden strokeWidth={2.25} />
            <span>{signal.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
