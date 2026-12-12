"use client";

import { Building2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { BUSINESS_CATEGORIES } from "@/lib/constants";
import { useSession } from "@/lib/session";
import { MerchantAvatar } from "../shell/merchant-avatar";

export function BusinessProfileCard() {
  const { business, ownerName, user } = useSession();
  if (!business) return null;
  const category = BUSINESS_CATEGORIES.find((c) => c.value === business.category)?.label ?? business.category;
  const rows = [
    { label: "Business name", value: business.name },
    { label: "Category", value: category },
    { label: "Location", value: business.location },
    { label: "Owner", value: ownerName ?? "Not set on this device" },
    { label: "Account email", value: user?.email ?? "Not set" },
    { label: "Contact phone", value: business.contactPhone ?? "Not set" },
    { label: "Customer contact email", value: business.contactEmail ?? "Not set" },
  ];
  return (
    <section aria-labelledby="profile-heading" className="rounded-xl border border-line bg-surface shadow-card">
      <div className="flex items-center gap-4 border-b border-line p-5 sm:p-6">
        <MerchantAvatar name={business.name} className="size-12 rounded-xl text-base" />
        <div className="min-w-0 flex-1">
          <h2 id="profile-heading" className="truncate text-base font-semibold text-ink">
            Business profile
          </h2>
          <p className="text-[13px] text-muted">Customers see this when they join your programme.</p>
        </div>
        <Badge tone={business.status === "ACTIVE" ? "success" : "danger"}>
          {business.status === "ACTIVE" ? "Active" : "Suspended"}
        </Badge>
      </div>
      <dl className="divide-y divide-line">
        {rows.map((r) => (
          <div key={r.label} className="grid gap-1 px-5 py-3.5 sm:grid-cols-[14rem_1fr] sm:px-6">
            <dt className="text-sm text-muted">{r.label}</dt>
            <dd className="break-words text-sm font-medium text-ink">{r.value}</dd>
          </div>
        ))}
      </dl>
      <p className="flex items-center gap-2 border-t border-line px-5 py-3.5 text-[13px] text-muted sm:px-6">
        <Building2 className="size-4 text-faint" aria-hidden="true" />
        Editing your profile, logo and staff accounts arrives in the next release.
      </p>
    </section>
  );
}
