import { parseDeployment, QIE_RPC_URLS, type TrueVendorDeployment } from "@truevendor/core";

/**
 * Public configuration. `NEXT_PUBLIC_*` variables must be referenced literally so Next.js
 * can inline them into the client bundle.
 */
function readDeployment(): TrueVendorDeployment | null {
  const raw = {
    chainId: 1990,
    startBlock: process.env.NEXT_PUBLIC_START_BLOCK,
    forwarder: process.env.NEXT_PUBLIC_FORWARDER,
    qieIdAdapter: process.env.NEXT_PUBLIC_QIE_ID_ADAPTER,
    registry: process.env.NEXT_PUBLIC_REGISTRY,
    tradeLog: process.env.NEXT_PUBLIC_TRADE_LOG,
    protectedPay: process.env.NEXT_PUBLIC_PROTECTED_PAY,
  };
  if (!raw.registry) return null;
  return parseDeployment(raw);
}

/** `null` until the contracts are deployed and the environment is configured. */
export const deployment = readDeployment();

const customRpc = process.env.NEXT_PUBLIC_QIE_RPC_URL;

/** RPC endpoints in failover order. A custom URL (e.g. a local fork) replaces the defaults. */
export const rpcUrls: readonly string[] = customRpc ? [customRpc] : QIE_RPC_URLS;

export const SITE_NAME = "TrueVendor";
export const SOURCE_URL = "https://github.com/martinvibes/truevendor";

/**
 * Public origin used to make link-preview image URLs absolute. On Vercel, Next.js infers it;
 * set NEXT_PUBLIC_SITE_URL when hosting elsewhere.
 */
export const SITE_URL = (() => {
  const raw = process.env.NEXT_PUBLIC_SITE_URL;
  if (!raw) return undefined;
  try {
    return new URL(raw);
  } catch {
    return undefined;
  }
})();
export const SITE_DESCRIPTION =
  "Check an Instagram, TikTok or WhatsApp seller before you pay. Free, instant, on QIE.";

/** Default lifetime of a verified channel before the seller must re-verify. */
export const BINDING_TTL_DAYS = 180;

/** WhatsApp number (digits with country code) sellers message to verify a WhatsApp channel. */
export const VERIFY_WHATSAPP = process.env.NEXT_PUBLIC_VERIFY_WHATSAPP?.replace(/\D/g, "") || null;
