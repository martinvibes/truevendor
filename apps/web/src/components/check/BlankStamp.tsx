/**
 * The stamp's place when there is no verdict to stamp: a dashed, empty ring with a question mark
 * (we couldn't read it) or an exclamation mark (the check didn't go through).
 */
export function BlankStamp({
  glyph = "unreadable",
  size = 148,
  className = "",
}: {
  glyph?: "unreadable" | "failed";
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      aria-hidden="true"
      className={`block shrink-0 -rotate-9 overflow-visible ${className}`}
    >
      <circle cx="100" cy="100" r="94" fill="var(--surface-2)" stroke="var(--line-strong)" strokeWidth="4" strokeDasharray="11 9" />
      <circle cx="100" cy="100" r="58" fill="none" stroke="var(--line-strong)" strokeWidth="1.4" />
      <g transform="translate(100 100)" fill="none" stroke="var(--ink-mute)" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
        {glyph === "unreadable" ? (
          <>
            <path d="M-14 -12 a14 14 0 1 1 20 12.6 c-4.6 2.2 -6 4.6 -6 9.4" />
            <circle cx="0" cy="25" r="1.5" fill="var(--ink-mute)" />
          </>
        ) : (
          <>
            <path d="M0 -24 V6" />
            <circle cx="0" cy="25" r="1.5" fill="var(--ink-mute)" />
          </>
        )}
      </g>
    </svg>
  );
}
