import type { Metadata } from "next";

import { PagesScreen } from "@/components/sell/PagesScreen";

export const metadata: Metadata = { title: "Pages" };

export default function SellPagesPage() {
  return <PagesScreen />;
}
