import type { Metadata } from "next";

import { PayoutsScreen } from "@/components/sell/PayoutsScreen";

export const metadata: Metadata = { title: "Payouts" };

export default function SellPayoutsPage() {
  return <PayoutsScreen />;
}
