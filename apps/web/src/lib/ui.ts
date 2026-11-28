/** Shared control styles, so every form in the app speaks the same visual language. */
export const ui = {
  label: "block font-semibold text-ink-strong",
  hint: "text-sm text-thread",
  input:
    "block w-full rounded-xl border-2 border-rule bg-surface px-4 py-3 text-base text-ink-strong placeholder:text-thread/60 focus:border-ink focus:outline-none disabled:opacity-60",
  select:
    "block w-full appearance-none rounded-xl border-2 border-rule bg-surface px-4 py-3 text-base text-ink-strong focus:border-ink focus:outline-none",
  primary:
    "inline-flex items-center justify-center gap-2 rounded-xl bg-ink-strong px-5 py-3 font-bold text-cloth hover:bg-ink disabled:cursor-not-allowed disabled:opacity-50",
  secondary:
    "inline-flex items-center justify-center gap-2 rounded-xl border-2 border-rule px-4 py-2.5 font-semibold text-ink hover:border-ink disabled:cursor-not-allowed disabled:opacity-50",
  link: "font-semibold text-ink-strong underline underline-offset-4",
  sectionTitle: "wide text-xl font-bold text-ink-strong",
  error: "border-l-4 border-no-match pl-4 text-ink-strong",
  success: "border-l-4 border-match pl-4 text-ink-strong",
} as const;
