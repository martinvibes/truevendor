/** A chat bubble holding a tick: verification for sellers who sell in DMs. */
export function LogoMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <path
        d="M6 4h20a4 4 0 0 1 4 4v13a4 4 0 0 1-4 4H13l-6.2 4.6A1 1 0 0 1 5 28.8V25a4 4 0 0 1-3-3.9V8a4 4 0 0 1 4-4Z"
        fill="currentColor"
      />
      <path
        d="m10 14.5 4 4 8-8"
        fill="none"
        stroke="var(--cloth)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
