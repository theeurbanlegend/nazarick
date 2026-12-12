"use client";

import { FlaskConical, Menu } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { BUSINESS_CATEGORIES } from "@/lib/constants";
import { env } from "@/lib/env";
import { useSession } from "@/lib/session";
import { NotificationsMenu } from "./notifications-menu";
import { ProfileMenu } from "./profile-menu";

export function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { business } = useSession();
  const category = BUSINESS_CATEGORIES.find((c) => c.value === business?.category)?.label;

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-canvas/85 backdrop-blur-md">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onOpenMenu}
          className="-ml-1 flex size-10 items-center justify-center rounded-lg text-ink-soft hover:bg-forest-50 lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="size-5" />
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-ink">{business?.name ?? "Your business"}</p>
          {category || business?.location ? (
            <p className="hidden truncate text-xs text-muted sm:block">
              {[category, business?.location].filter(Boolean).join(" · ")}
            </p>
          ) : null}
        </div>

        {env.apiMode === "mock" ? (
          <Badge
            tone="warning"
            title="Sample data for demonstration. Nothing shown here is recorded on Cardano."
            className="shrink-0"
          >
            <FlaskConical aria-hidden="true" />
            <span className="hidden sm:inline">Demo data</span>
            <span className="sm:hidden">Demo</span>
          </Badge>
        ) : null}

        <div className="flex shrink-0 items-center gap-1">
          <NotificationsMenu />
          <ProfileMenu />
        </div>
      </div>
    </header>
  );
}
