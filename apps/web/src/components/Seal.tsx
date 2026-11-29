const TEETH = Array.from({ length: 48 }, (_, i) => {
  const a = (i / 48) * Math.PI * 2;
  const p = (r: number) => [120 + r * Math.cos(a), 120 + r * Math.sin(a)].map((n) => n.toFixed(2));
  const [x1, y1] = p(100);
  const [x2, y2] = p(114);
  return { x1, y1, x2, y2, w: i % 4 === 0 ? 7 : 4 };
});

/** The verified-seller seal: gold, toothed like a notary's embosser, with a tick. */
export function Seal({ size = 46, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 240 240" width={size} height={size} aria-hidden="true" className={`block shrink-0 ${className}`}>
      <circle cx="120" cy="120" r="112" fill="var(--surface)" />
      {TEETH.map((t, i) => (
        <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke="var(--gold)" strokeWidth={t.w} strokeLinecap="round" />
      ))}
      <circle cx="120" cy="120" r="88" fill="var(--gold)" stroke="var(--hard)" strokeWidth="5" />
      <path
        d="M78 124 l28 28 l58 -62"
        fill="none"
        stroke="var(--on-gold)"
        strokeWidth="20"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
