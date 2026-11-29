import type { Metadata } from "next";

import { DeliveriesScreen } from "@/components/sell/DeliveriesScreen";

export const metadata: Metadata = { title: "Deliveries" };

export default function SellDeliveriesPage() {
  return <DeliveriesScreen />;
}
