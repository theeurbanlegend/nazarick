"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { BUSINESS_CATEGORIES, ROUTES } from "@/lib/constants";
import { useSession } from "@/lib/session";
import { MerchantAvatar } from "./merchant-avatar";

export function SidebarMerchantCard({ onNavigate }: { onNavigate?: () => void }) {
  const { business, ownerName, user } = useSession();
  const name = business?.name ?? "Your business";
  const category = BUSINESS_CATEGORIES.find((c) => c.value === business?.category)?.label;
  return (
    <Link
      href={ROUTES.settings}
      onClick={onNavigate}
      className="group flex items-center gap-3 rounded-xl border border-line bg-canvas p-2.5 transition-colors hover:border-forest-100 hover:bg-forest-50"
    >
      <MerchantAvatar name={name} logoUrl={business?.logoUrl} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-ink">{name}</span>
        <span className="block truncate text-xs text-muted">
          {ownerName ?? category ?? user?.email}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-faint transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      <span className="sr-only">Business settings</span>
    </Link>
  );
}
