/** Where a protected payment is: paid in, held, then released (or refunded, or split). */
export type EscrowStage = "unpaid" | "held" | "frozen" | "released" | "refunded" | "split";

type StepState = "done" | "current" | "bad" | "todo";

const BAR: Record<StepState, string> = {
  done: "bg-tick",
  current: "bg-gold",
  bad: "bg-no-match",
  todo: "bg-line-strong",
};

const SPOKEN: Record<StepState, string> = { done: "done", current: "now", bad: "frozen", todo: "next" };

export function EscrowTrack({ stage, seller }: { stage: EscrowStage; seller: string }) {
  const closed = stage === "released" || stage === "refunded" || stage === "split";
  const steps: { label: string; state: StepState }[] = [
    { label: "You pay in", state: stage === "unpaid" ? "current" : "done" },
    {
      label: stage === "frozen" ? "Frozen" : "Held until you confirm",
      state: stage === "held" ? "current" : stage === "frozen" ? "bad" : closed ? "done" : "todo",
    },
    {
      label: stage === "refunded" ? "Refunded to you" : stage === "split" ? "Split after review" : `Released to ${seller}`,
      state: closed ? "done" : "todo",
    },
  ];

  return (
    <ol className="grid grid-cols-3 gap-2 sm:gap-3">
      {steps.map((step) => (
        <li key={step.label} className="min-w-0" aria-current={step.state === "current" ? "step" : undefined}>
          <i aria-hidden className={`block h-1.5 rounded-full ${BAR[step.state]}`} />
          <p
            className={`mt-2 text-[0.8rem] leading-snug font-semibold break-words sm:text-sm ${
              step.state === "todo" ? "text-ink-mute" : step.state === "bad" ? "text-no-match" : "text-ink"
            }`}
          >
            {step.label}
            <span className="sr-only"> ({SPOKEN[step.state]})</span>
          </p>
        </li>
      ))}
    </ol>
  );
}
