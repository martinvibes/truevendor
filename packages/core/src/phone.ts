/**
 * Phone number handling for WhatsApp bindings. Numbers never touch the chain: the registry
 * stores a keyed commitment (see `server.ts`) plus the masked hint produced here.
 */

/** Country calling code assumed for local numbers (Nigeria). */
export const DEFAULT_COUNTRY_CODE = "234";

/**
 * Normalises a phone number to E.164 (`+2348031234567`).
 *
 * Accepts international (`+234 803 123 4567`, `002348031234567`), country-code-without-plus
 * (`2348031234567`) and Nigerian national format (`08031234567`). Returns `null` when the
 * input is not a plausible phone number.
 */
export function normalizePhone(raw: string, countryCode = DEFAULT_COUNTRY_CODE): string | null {
  const trimmed = raw.trim();
  if (!/^[+\d][\d\s().-]*$/.test(trimmed)) return null;

  let digits = trimmed.replace(/[^\d]/g, "");
  if (trimmed.startsWith("+")) {
    // already international
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0") && digits.length === 11) {
    digits = countryCode + digits.slice(1);
  } else if (!digits.startsWith(countryCode)) {
    return null;
  }

  if (digits.length < 8 || digits.length > 15) return null;
  if (digits.startsWith(countryCode) && countryCode === "234" && digits.length !== 13) return null;
  return `+${digits}`;
}

/** "+234 *** *** 4567" — safe to publish; at most 24 bytes to fit the on-chain hint limit. */
export function maskPhone(e164: string): string {
  const digits = e164.replace(/^\+/, "");
  const last4 = digits.slice(-4);
  const countryCode = digits.startsWith(DEFAULT_COUNTRY_CODE)
    ? DEFAULT_COUNTRY_CODE
    : digits.slice(0, Math.min(3, digits.length - 4));
  return `+${countryCode} *** *** ${last4}`;
}
