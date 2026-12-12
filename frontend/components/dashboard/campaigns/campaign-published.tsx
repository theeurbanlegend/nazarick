"use client";

import Link from "next/link";
import { ArrowRight, CircleCheck, List } from "lucide-react";
import type { CampaignRecord } from "@/api/loyalty-model";
import { buttonVariants } from "@/components/ui/button-variants";
import { ROUTES } from "@/lib/constants";
import { formatNumber } from "@/lib/format";
import { CampaignQr } from "./campaign-qr";
import { ruleShort } from "./campaign-meta";

/** Shown after publishing: the join code, QR and link the merchant needs next. */
export function CampaignPublished({ campaign }: { campaign: CampaignRecord }) {
  return (
    <div className="mx-auto max-w-3xl animate-fade-up">
      <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
        <div className="grid gap-8 p-6 sm:p-8 md:grid-cols-[1fr_auto] md:items-start">
          <div>
            <span className="flex size-12 items-center justify-center rounded-xl bg-success-50 text-success-700">
              <CircleCheck className="size-6" aria-hidden="true" />
            </span>
            <h1 className="mt-5 text-2xl font-semibold tracking-[-0.025em] text-ink">
              {campaign.name} is live
            </h1>
            <p className="mt-2 max-w-md text-[15px] leading-6 text-muted">
              Print the QR code for your counter or share the join link. Customers who join start earning straight away.
            </p>

            <dl className="mt-6 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-line bg-canvas p-3.5">
                <dt className="text-xs text-muted">Campaign code</dt>
                <dd className="mt-0.5 font-mono text-lg font-semibold tracking-wide text-ink">{campaign.joinCode}</dd>
              </div>
              <div className="rounded-lg border border-line bg-canvas p-3.5">
                <dt className="text-xs text-muted">Earning</dt>
                <dd className="mt-0.5 text-sm font-medium text-ink">{ruleShort(campaign.rules)}</dd>
              </div>
              <div className="rounded-lg border border-line bg-canvas p-3.5 sm:col-span-2">
                <dt className="text-xs text-muted">Reward</dt>
                <dd className="mt-0.5 text-sm font-medium text-ink">
                  {campaign.reward.name} at {formatNumber(campaign.rewardThreshold)} points
                </dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link href={ROUTES.campaign(campaign.id)} className={buttonVariants()}>
                View campaign
                <ArrowRight aria-hidden="true" />
              </Link>
              <Link href={ROUTES.campaigns} className={buttonVariants({ variant: "secondary" })}>
                <List aria-hidden="true" />
                All campaigns
              </Link>
            </div>
          </div>
          <CampaignQr
            campaignName={campaign.name}
            joinCode={campaign.joinCode}
            joinUrl={campaign.joinUrl}
            className="md:w-64"
          />
        </div>
      </section>
    </div>
  );
}
