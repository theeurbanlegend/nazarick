"use client";

import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { DASHBOARD_NAV, ROUTES } from "@/lib/constants";
import { NavItem } from "./nav-item";
import { NAV_ICONS } from "./nav-icons";

function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  if (href === ROUTES.dashboard) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavList({ pathname, onNavigate }: { pathname: string | null; onNavigate?: () => void }) {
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

function CurrentNav({ onNavigate }: { onNavigate?: () => void }) {
  return <NavList pathname={usePathname()} onNavigate={onNavigate} />;
}

/**
 * The pathname is only known at request time on dynamic routes
 * (e.g. /dashboard/campaigns/[id]), so the prerendered shell shows the same
 * nav without a highlight until it streams in.
 */
export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Suspense fallback={<NavList pathname={null} onNavigate={onNavigate} />}>
      <CurrentNav onNavigate={onNavigate} />
    </Suspense>
  );
}
