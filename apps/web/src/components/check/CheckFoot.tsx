"use client";

import type { TraceStep } from "@truevendor/core";
import { ArrowRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import { CheckRow, type TickTone } from "./Tick";

/** Reading and searching are checks that ran; an "info" comparison found nothing either way. */
function toneOf(step: TraceStep): TickTone {
  switch (step.result) {
    case "pass":
      return "yes";
    case "warn":
      return "partial";
    case "fail":
      return "no";
    case "info":
      return step.step === "read" || step.step === "search" ? "yes" : "info";
  }
}

const BAR: Record<TickTone, string> = { yes: "t-yes", partial: "t-partial", no: "t-no", info: "" };

/**
 * The card's foot: one bar per check, "N checks at block …" with a toggle that opens the
 * step-by-step list, and a way to the verified seller's pass.
 */
export function CheckFoot({
  trace,
  blockNumber,
  seller,
}: {
  trace: TraceStep[];
  blockNumber: string;
  seller: { qieName: string; href: string } | null;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const tones = trace.map(toneOf);
  const block = Number(blockNumber).toLocaleString("en-US");

  return (
    // On phones the opened list sits right under its toggle, above the full-width button.
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-line px-[18px] py-3 sm:pr-[18px] sm:pl-[26px]">
      {/* The whole line is the toggle; on phones "Show" gives way to a chevron so the line fits. */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={listId}
        className="group flex min-w-0 cursor-pointer items-center gap-x-1.5 text-left text-[0.8rem] text-ink-soft max-sm:w-full sm:text-[0.88rem]"
      >
        <span className="ticks mr-1.5 shrink-0" aria-hidden="true">
          {tones.map((tone, i) => (
            <i key={i} className={`${BAR[tone]} max-sm:w-3`} />
          ))}
        </span>
        <span className="num min-w-0">
          {trace.length === 1 ? "1 check" : `${trace.length} checks`} at block {block}
        </span>
        <span className="text-ink-mute max-sm:hidden" aria-hidden="true">
          ·
        </span>
        <span className="font-semibold text-ink underline decoration-line-strong underline-offset-[3px] group-hover:decoration-gold-3 max-sm:sr-only">
          {open ? "Hide" : "Show"}
          <span className="sr-only"> what we checked</span>
        </span>
        <ChevronDown
          className={`ml-auto size-4 shrink-0 text-ink-mute transition-transform sm:hidden ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>
      {seller && (
        <Link href={seller.href} className="btn btn-ghost btn-sm max-sm:order-2 max-sm:w-full">
          View {seller.qieName}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      )}
      <ol id={listId} hidden={!open} className="grid w-full gap-3 sm:order-3 sm:mt-1 sm:mb-2">
        {trace.map((step, i) => (
          <CheckRow key={`${step.step}-${i}`} tone={tones[i]!}>
            {step.text}
          </CheckRow>
        ))}
      </ol>
    </div>
  );
}
