import type { Metadata } from "next";

import { ReceiptsScreen } from "@/components/sell/ReceiptsScreen";

export const metadata: Metadata = { title: "Receipts" };

export default function SellReceiptsPage() {
  return <ReceiptsScreen />;
}
