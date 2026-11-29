/** Shared control styles, so every form in the app speaks the same visual language. Classes live in globals.css. */
export const ui = {
  label: "block text-sm font-semibold text-ink",
  hint: "text-sm text-ink-soft",
  input: "field",
  inputMono: "field field-mono",
  select: "field appearance-none",
  primary: "btn btn-primary",
  secondary: "btn btn-ghost",
  primarySm: "btn btn-sm btn-primary",
  secondarySm: "btn btn-sm btn-ghost",
  danger: "btn btn-danger",
  link: "font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-gold-3",
  sectionTitle: "display text-xl text-ink",
  error: "note note-bad text-ink",
  success: "note note-ok text-ink",
} as const;
