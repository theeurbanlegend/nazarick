import type { Metadata } from "next";
import { OverviewScreen } from "@/components/dashboard/overview/overview-screen";

export const metadata: Metadata = { title: "Overview" };

export default function DashboardOverviewPage() {
  return <OverviewScreen />;
}
