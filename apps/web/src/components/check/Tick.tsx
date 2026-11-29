export type TickTone = "yes" | "partial" | "no" | "info";

const SPOKEN: Record<TickTone, string> = { yes: "Passed", partial: "Warning", no: "Failed", info: "Note" };

/** The round tick beside a checklist row, in the colour of its result. */
export function TickIcon({ tone }: { tone: TickTone }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" className={`tick-${tone}`} aria-hidden="true">
      <circle cx="10" cy="10" r="9" fill="currentColor" opacity={tone === "yes" ? 0.16 : 0.18} />
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {tone === "yes" && <path d="M6 10.4l2.6 2.6L14 7.4" />}
        {(tone === "partial" || tone === "no") && <path d="M7 7l6 6M13 7l-6 6" />}
        {tone === "info" && <path d="M6.5 10h7" />}
      </g>
    </svg>
  );
}

/** A screen-reader prefix, since the tick's colour carries the result. */
export function TickSpoken({ tone }: { tone: TickTone }) {
  return <span className="sr-only">{SPOKEN[tone]}: </span>;
}

/** One checklist row: tick, then text. Handles, .qie names and addresses are set in mono. */
export function CheckRow({ tone, children }: { tone: TickTone; children: string }) {
  return (
    <li className="check">
      <TickIcon tone={tone} />
      <span className="num">
        <TickSpoken tone={tone} />
        {monoTokens(children)}
      </span>
    </li>
  );
}

const TOKEN = /(@[a-z0-9._]*[a-z0-9_]|\b[a-z0-9-]+\.qie\b|\b0x[0-9a-f]{3,}…[0-9a-f]{3,}|\b[13bT][1-9A-HJ-NP-Za-km-z]{3,}…[1-9A-HJ-NP-Za-km-z]{3,})/gi;

function monoTokens(text: string) {
  return text.split(TOKEN).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="font-mono text-[0.95em]">
        {part}
      </span>
    ) : (
      part
    ),
  );
}
