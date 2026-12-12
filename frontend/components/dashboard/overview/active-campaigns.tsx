import Link from "next/link";
import { ArrowRight, Megaphone, Plus } from "lucide-react";
import type { Campaign } from "@/api/types";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { ROUTES } from "@/lib/constants";
import type { DashboardMetrics } from "@/lib/dashboard-metrics";
import { CampaignRow } from "./campaign-row";

interface ActiveCampaignsProps {
  campaigns: Campaign[];
  perCampaign: DashboardMetrics["perCampaign"];
}

export function ActiveCampaigns({ campaigns, perCampaign }: ActiveCampaignsProps) {
  const active = campaigns.filter((c) => c.status === "ACTIVE");
  return (
    <section aria-labelledby="campaigns-heading" className="flex h-full flex-col rounded-xl border border-line bg-surface shadow-card">
      <div className="flex items-center justify-between gap-3 px-5 pb-1 pt-5 sm:px-6">
        <div>
          <h2 id="campaigns-heading" className="text-base font-semibold text-ink">
            Active campaigns
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">
            {active.length} running · figures from the last 5 weeks
          </p>
        </div>
        {campaigns.length ? (
          <Link href={ROUTES.campaigns} className="inline-flex items-center gap-1 text-sm font-medium text-teal-700 hover:underline">
            Manage
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      {active.length === 0 ? (
        <EmptyState
          className="flex-1 justify-center"
          Icon={Megaphone}
          title="No active campaigns"
          description="Create a campaign to start rewarding visits. Customers join by scanning its QR code."
          action={
            <Link href={ROUTES.newCampaign} className={buttonVariants({ size: "sm" })}>
              <Plus aria-hidden="true" />
              Create campaign
            </Link>
          }
        />
      ) : (
        <>
          <ul className="flex-1 divide-y divide-line">
            {active.map((c) => (
              <CampaignRow
                key={c.id}
                campaign={c}
                pointsIssued={perCampaign[c.id]?.pointsIssued ?? 0}
                redemptions={perCampaign[c.id]?.redemptions ?? 0}
              />
            ))}
          </ul>
          <div className="border-t border-line p-3">
            <Link
              href={ROUTES.newCampaign}
              className={buttonVariants({ variant: "ghost", size: "sm", block: true, className: "text-teal-700" })}
            >
              <Plus aria-hidden="true" />
              New campaign
            </Link>
          </div>
        </>
      )}
    </section>
  );
}
