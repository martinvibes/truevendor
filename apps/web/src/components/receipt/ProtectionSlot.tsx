import type { ApiEscrow } from "@/lib/api";

import { EscrowPanel } from "./EscrowPanel";
import { PayWithProtection } from "./PayWithProtection";

/**
 * "Pay with protection": the ProtectedPay escrow on a protected receipt link (v2, priced in QUSDC).
 * Unpaid, the buyer pays in (QUSDC, or QIE swapped on QIEDEX); paid, it shows the held payment
 * with Confirm delivery (release) and Report a problem (freeze); closed, how it was settled.
 */
export function ProtectionSlot({
  payload,
  escrow,
  sellerName,
}: {
  payload: string;
  escrow: ApiEscrow | null;
  sellerName: string;
}) {
  if (!escrow) return <PayWithProtection payload={payload} sellerName={sellerName} />;
  return <EscrowPanel escrow={escrow} payload={payload} sellerName={sellerName} />;
}
