"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Gift, Megaphone, SearchX, TicketCheck, Trophy, Users } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { FilterChips } from "@/components/ui/filter-chips";
import { PageHeader } from "@/components/ui/page-header";
import { SearchInput } from "@/components/ui/search-input";
import { Skeleton } from "@/components/ui/skeleton";
import { ROUTES } from "@/lib/constants";
import { formatNumber } from "@/lib/format";
import type { RewardStatus, RewardView } from "@/lib/loyalty-reports";
import { fetchRewards } from "@/lib/loyalty-service";
import { useMerchant } from "@/lib/use-merchant";
import { useResource } from "@/lib/use-resource";
import { MetricCard } from "../overview/metric-card";

const STATUS: Record<RewardStatus, { label: string; tone: BadgeTone }> = {
  AVAILABLE: { label: "Available", tone: "success" },
  PAUSED: { label: "Paused", tone: "warning" },
  ENDED: { label: "Ended", tone: "neutral" },
};

type Filter = "ALL" | RewardStatus;

export function RewardsScreen() {
  const merchant = useMerchant();
  const loader = useMemo(() => (merchant ? () => fetchRewards(merchant) : null), [merchant]);
  const { state, retry, retrying } = useResource(loader);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rewards"
        description="What your customers are working towards. Each campaign has one reward."
        actions={
          <Link href={ROUTES.redeem} className={buttonVariants({ variant: "primary" })}>
            <TicketCheck aria-hidden="true" />
            Redeem a reward
          </Link>
        }
      />
      {state.status === "loading" ? (
        <div className="space-y-6" role="status" aria-label="Loading rewards">
          <div className="grid gap-4 sm:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-32 rounded-xl" />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {Array.from({ length: 2 }, (_, i) => (
              <Skeleton key={i} className="h-56 rounded-xl" />
            ))}
          </div>
        </div>
      ) : null}
      {state.status === "error" ? (
        <ErrorState title="We couldn't load your rewards" message={state.message} onRetry={() => void retry()} retrying={retrying} />
      ) : null}
      {state.status === "ready" ? <RewardsList rewards={state.data.rewards} /> : null}
    </div>
  );
}

function RewardsList({ rewards }: { rewards: RewardView[] }) {
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState("");

  if (rewards.length === 0) {
    return (
      <section className="rounded-xl border border-line bg-surface shadow-card">
        <EmptyState
          Icon={Gift}
          title="No rewards yet"
          description="Rewards come from your campaigns. Create a campaign to offer your first reward."
          action={
            <Link href={ROUTES.newCampaign} className={buttonVariants({ variant: "primary" })}>
              Create campaign
            </Link>
          }
        />
      </section>
    );
  }

  const q = query.trim().toLowerCase();
  const searched = rewards.filter(
    (r) => !q || r.campaign.reward.name.toLowerCase().includes(q) || r.campaign.name.toLowerCase().includes(q),
  );
  const shown = searched.filter((r) => filter === "ALL" || r.status === filter);
  const count = (s: RewardStatus) => searched.filter((r) => r.status === s).length;
  const totalRedemptions = rewards.reduce((s, r) => s + r.redemptions, 0);
  const readyNow = rewards.filter((r) => r.status === "AVAILABLE").reduce((s, r) => s + r.readyNow, 0);
  const top = [...rewards].sort((a, b) => b.redemptions - a.redemptions)[0];

  return (
    <div className="space-y-6">
      <section aria-label="Reward summary" className="grid gap-4 sm:grid-cols-3">
        <MetricCard
          label="Rewards available"
          value={formatNumber(rewards.filter((r) => r.status === "AVAILABLE").length)}
          Icon={Gift}
          delta={null}
          deltaLabel={null}
          caption={`of ${formatNumber(rewards.length)} across your campaigns`}
        />
        <MetricCard
          label="Rewards redeemed"
          value={formatNumber(totalRedemptions)}
          Icon={Trophy}
          delta={null}
          deltaLabel={null}
          caption={top && top.redemptions > 0 ? `most popular: ${top.campaign.reward.name}` : "none redeemed yet"}
        />
        <MetricCard
          label="Ready to redeem now"
          value={formatNumber(readyNow)}
          Icon={Users}
          delta={null}
          deltaLabel={null}
          caption={`${readyNow === 1 ? "customer has" : "customers have"} enough confirmed points`}
        />
      </section>

      <section aria-labelledby="reward-list-heading" className="space-y-4">
        <h2 id="reward-list-heading" className="sr-only">
          Reward list
        </h2>
        <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-card sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <FilterChips
            label="Filter rewards by status"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "ALL", label: "All", count: searched.length },
              { value: "AVAILABLE", label: "Available", count: count("AVAILABLE") },
              { value: "PAUSED", label: "Paused", count: count("PAUSED") },
              { value: "ENDED", label: "Ended", count: count("ENDED") },
            ]}
          />
          <SearchInput label="Search rewards" placeholder="Reward or campaign" value={query} onValueChange={setQuery} className="lg:w-72" />
        </div>

        {shown.length === 0 ? (
          <section className="rounded-xl border border-line bg-surface shadow-card">
            <EmptyState
              Icon={SearchX}
              title="No rewards match"
              description="Try a different search or status."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setFilter("ALL");
                    setQuery("");
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          </section>
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2">
            {shown.map((r) => (
              <RewardCard key={r.campaign.id} r={r} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function RewardCard({ r }: { r: RewardView }) {
  const { campaign } = r;
  const status = STATUS[r.status];
  return (
    <li className="flex flex-col rounded-xl border border-line bg-surface shadow-card">
      <div className="flex items-start gap-4 p-5 sm:p-6">
        <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-lime-100 text-forest-800">
          {campaign.reward.imageDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- local data URL
            <img src={campaign.reward.imageDataUrl} alt="" className="size-full object-cover" />
          ) : (
            <Gift className="size-6" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-ink">{campaign.reward.name}</h3>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
          {campaign.reward.description ? <p className="mt-1 text-sm text-ink-soft">{campaign.reward.description}</p> : null}
          <p className="mt-2 flex items-center gap-1.5 text-[13px] text-muted">
            <Megaphone className="size-3.5 text-faint" aria-hidden="true" />
            <Link href={ROUTES.campaign(campaign.id)} className="font-medium text-teal-700 hover:underline">
              {campaign.name}
            </Link>
          </p>
        </div>
      </div>
      <dl className="grid grid-cols-3 border-y border-line text-center">
        {[
          ["Points required", formatNumber(campaign.rewardThreshold)],
          ["Redemptions", formatNumber(r.redemptions)],
          ["Ready now", r.status === "AVAILABLE" ? formatNumber(r.readyNow) : "—"],
        ].map(([label, value]) => (
          <div key={label} className="px-2 py-3 [&:not(:first-child)]:border-l [&:not(:first-child)]:border-line">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto flex flex-wrap justify-end gap-2 p-4 sm:px-6">
        <Link href={ROUTES.campaign(campaign.id)} className={buttonVariants({ variant: "secondary", size: "sm" })}>
          View campaign
        </Link>
        {r.status === "AVAILABLE" ? (
          <Link href={ROUTES.redeem} className={buttonVariants({ variant: "accent", size: "sm" })}>
            <TicketCheck aria-hidden="true" />
            Redeem
          </Link>
        ) : null}
      </div>
    </li>
  );
}
