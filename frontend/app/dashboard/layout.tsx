import { RequireSession } from "@/components/dashboard/require-session";
import { DashboardShell } from "@/components/dashboard/shell/dashboard-shell";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireSession>
      <DashboardShell>{children}</DashboardShell>
    </RequireSession>
  );
}
