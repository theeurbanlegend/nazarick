"use client";

import { usePathname } from "next/navigation";
import { DASHBOARD_NAV, ROUTES } from "@/lib/constants";
import { NavItem } from "./nav-item";
import { NAV_ICONS } from "./nav-icons";

function isActive(pathname: string, href: string) {
  if (href === ROUTES.dashboard) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Dashboard" className="flex flex-col gap-1">
      {DASHBOARD_NAV.map((item) => (
        <NavItem
          key={item.key}
          href={item.href}
          label={item.label}
          Icon={NAV_ICONS[item.key]}
          active={isActive(pathname, item.href)}
          onNavigate={onNavigate}
        />
      ))}
    </nav>
  );
}
