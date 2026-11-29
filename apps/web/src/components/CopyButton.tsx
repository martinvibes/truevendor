"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

/**
 * Copies `value`. `iconOnly` draws the small square button used beside addresses; `label`
 * then becomes its accessible name.
 */
export function CopyButton({
  value,
  label = "Copy",
  iconOnly = false,
}: {
  value: string;
  label?: string;
  iconOnly?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  const icon = copied ? (
    <Check className="size-4 text-tick" aria-hidden strokeWidth={2.25} />
  ) : (
    <Copy className="size-4" aria-hidden />
  );

  if (iconOnly) {
    return (
      <button type="button" onClick={copy} className="icon-btn icon-btn-sm" aria-label={label} title={label}>
        {icon}
        <span className="sr-only" aria-live="polite">
          {copied ? "Copied" : ""}
        </span>
      </button>
    );
  }

  return (
    <button type="button" onClick={copy} className="btn btn-ghost btn-sm shrink-0">
      {icon}
      <span aria-live="polite">{copied ? "Copied" : label}</span>
    </button>
  );
}
