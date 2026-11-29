import type { CSSProperties } from "react";

import { diffChars, diffEnds, type DiffSegment } from "@/lib/diff";

/**
 * What they sent beside what is verified, with the characters that differ boxed: the fastest way
 * to see that "ada_fashion" is not "ada.fashion". `long` is for addresses: the cells stack and the
 * whole changed middle is marked.
 */
export function CharDiff({
  checked,
  genuine,
  sentLabel = "They sent",
  genuineLabel = "Verified",
  tone = "close",
  long = false,
}: {
  checked: string;
  genuine: string;
  sentLabel?: string;
  genuineLabel?: string;
  /** The colour of the boxes on what they sent. */
  tone?: "close" | "no-match";
  long?: boolean;
}) {
  const [checkedSegments, genuineSegments] = long ? diffEnds(checked, genuine) : diffChars(checked, genuine);
  return (
    <div className={`grid gap-2.5 ${long ? "" : "sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center sm:gap-3.5"}`}>
      <Cell label={sentLabel} segments={checkedSegments} colour={`var(--${tone})`} long={long} />
      <span className={`label text-[0.78rem] ${long ? "hidden" : "hidden sm:block"}`} aria-hidden="true">
        vs
      </span>
      <Cell label={genuineLabel} segments={genuineSegments} colour="var(--match)" long={long} />
    </div>
  );
}

function Cell({ label, segments, colour, long }: { label: string; segments: DiffSegment[]; colour: string; long: boolean }) {
  return (
    <div className="diff-cell">
      <p className="label text-[0.72rem] leading-tight">{label}</p>
      <p className={`diff-val mt-0.5 ${long ? "text-[0.84rem] leading-[1.6]" : ""}`}>
        {segments.map((s, i) =>
          s.changed ? (
            <span
              key={i}
              className={`ch ${long ? "inline box-decoration-clone" : ""}`}
              style={{ "--g": colour } as CSSProperties}
            >
              {s.text}
            </span>
          ) : (
            <span key={i}>{s.text}</span>
          ),
        )}
      </p>
    </div>
  );
}
