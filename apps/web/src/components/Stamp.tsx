import type { VerdictStatus } from "@truevendor/core";
import { useId } from "react";

type Look = { colour: string; word: string; glyph: React.ReactNode };

const LOOKS: Record<Exclude<VerdictStatus, "invalid">, Look> = {
  match: {
    colour: "var(--match)",
    word: "MATCH",
    glyph: <path d="M-24 1 L-8 17 L24 -16" strokeWidth="9" strokeLinejoin="round" />,
  },
  close_match: {
    colour: "var(--close)",
    word: "CLOSE MATCH",
    glyph: <path d="M-24 -6 q12 -12 24 0 t24 0 M-24 12 q12 -12 24 0 t24 0" strokeWidth="8" />,
  },
  no_match: {
    colour: "var(--no-match)",
    word: "NO MATCH",
    glyph: <path d="M-17 -17 L17 17 M17 -17 L-17 17" strokeWidth="9" />,
  },
  unverified: {
    colour: "var(--unverified)",
    word: "NOT VERIFIED",
    glyph: <path d="M-22 0 H22" strokeWidth="9" />,
  },
};

const C = 100;
const R = 73;
const RIM = `M ${C - R},${C} a ${R},${R} 0 1,1 ${2 * R},0 a ${R},${R} 0 1,1 ${-2 * R},0`;

/**
 * The verdict stamp: a rubber stamp with the verdict word around the rim and a glyph in the middle.
 * The word is repeated and spaced to fill the rim exactly. `animate` presses it on once.
 */
export function Stamp({
  status,
  size = 148,
  animate = false,
  className = "",
}: {
  status: VerdictStatus;
  size?: number;
  animate?: boolean;
  className?: string;
}) {
  const rimId = useId();
  const look = LOOKS[status === "invalid" ? "unverified" : status];
  const ring = `${look.word} · `.repeat(look.word.length > 9 ? 2 : 3);

  return (
    <span className={`inline-block shrink-0 ${animate ? "animate-stamp" : ""} ${className}`}>
      <svg
        viewBox="0 0 200 200"
        width={size}
        height={size}
        role="img"
        aria-label={look.word.toLowerCase().replace(/^./, (c) => c.toUpperCase())}
        className="block -rotate-9 overflow-visible"
      >
        <defs>
          <path id={rimId} d={RIM} />
        </defs>
        <circle cx={C} cy={C} r="95" fill={`color-mix(in srgb, ${look.colour} 9%, var(--surface))`} stroke={look.colour} strokeWidth="4" />
        <circle cx={C} cy={C} r="88" fill="none" stroke={look.colour} strokeWidth="1.4" />
        <text fill={look.colour} fontFamily="var(--font-sans)" fontSize="16.5" fontWeight="800" aria-hidden="true">
          <textPath href={`#${rimId}`} textLength={2 * Math.PI * R} lengthAdjust="spacing">
            {ring}
          </textPath>
        </text>
        <circle cx={C} cy={C} r="58" fill="none" stroke={look.colour} strokeWidth="1.4" opacity="0.7" />
        <g transform={`translate(${C} ${C})`} fill="none" stroke={look.colour} strokeLinecap="round">
          {look.glyph}
        </g>
      </svg>
    </span>
  );
}
