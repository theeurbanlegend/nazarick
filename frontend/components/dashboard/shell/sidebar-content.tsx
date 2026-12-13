import { Logo } from "@/components/ui/logo";
import { ServiceStatusPill } from "@/components/ui/service-status";
import { ROUTES } from "@/lib/constants";
import { SidebarMerchantCard } from "./sidebar-merchant-card";
import { SidebarNav } from "./sidebar-nav";

/** Shared by the desktop sidebar and the mobile sheet. */
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 shrink-0 items-center px-5">
        <Logo href={ROUTES.dashboard} size="sm" />
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">Menu</p>
        <SidebarNav onNavigate={onNavigate} />
      </div>
      <div className="shrink-0 border-t border-line p-3">
        <ServiceStatusPill className="mb-2.5 px-2.5" />
        <SidebarMerchantCard onNavigate={onNavigate} />
      </div>
    </div>
  );
}
