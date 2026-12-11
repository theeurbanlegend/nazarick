import type { Metadata } from "next";
import { DashboardPreviewShell } from "@/components/dashboard/dashboard-preview-shell";
import { RequireSession } from "@/components/dashboard/require-session";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <RequireSession>
      <DashboardPreviewShell />
    </RequireSession>
  );
}
