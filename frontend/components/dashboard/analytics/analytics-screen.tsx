"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChartColumn, ChartNoAxesColumnIncreasing, Gift, Repeat, Sparkles, Table2, Users } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { ROUTES } from "@/lib/constants";
import { formatNumber } from "@/lib/format";
import type { Analytics, WeekBucket } from "@/lib/loyalty-reports";
import { fetchAnalytics } from "@/lib/loyalty-service";
import { useMerchant } from "@/lib/use-merchant";
import { useResource } from "@/lib/use-resource";
import { CampaignStatusBadge } from "../campaigns/campaign-meta";
import { MetricCard } from "../overview/metric-card";
import { niceTicks } from "../overview/chart-scale";

export function AnalyticsScreen() {
  const merchant = useMerchant();
  const loader = useMemo(() => (merchant ? () => fetchAnalytics(merchant) : null), [merchant]);
  const { state, retry, retrying } = useResource(loader);

  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" description="How your loyalty programme keeps customers coming back." />
      {state.status === "loading" ? (
        <div className="space-y-6" role="status" aria-label="Loading analytics">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-32 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-80 w-full rounded-xl" />
          <div className="grid gap-6 lg:grid-cols-2">
            <Skeleton className="h-64 rounded-xl" />
            <Skeleton className="h-64 rounded-xl" />
          </div>
        </div>
      ) : null}
      {state.status === "error" ? (
        <ErrorState title="We couldn't load your analytics" message={state.message} onRetry={() => void retry()} retrying={retrying} />
      ) : null}
      {state.status === "ready" ? <AnalyticsBody a={state.data} /> : null}
    </div>
  );
}

function AnalyticsBody({ a }: { a: Analytics }) {
  const { totals } = a;
  if (totals.customers === 0) {
    return (
      <section className="rounded-xl border border-line bg-surface shadow-card">
        <EmptyState
          Icon={ChartNoAxesColumnIncreasing}
          title="No activity to analyse yet"
          description="Once customers join and you record visits, you'll see retention, points and reward trends here."
          action={
            <Link href={ROUTES.campaigns} className={buttonVariants({ variant: "primary" })}>
              Go to campaigns
            </Link>
          }
        />
      </section>
    );
  }
  const redeemedShare = totals.pointsEarned ? Math.round((totals.pointsRedeemed / totals.pointsEarned) * 100) : 0;
  return (
    <div className="space-y-6 animate-fade-up">
      <section aria-label="Key figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Total customers" value={formatNumber(totals.customers)} Icon={Users} delta={null} deltaLabel={null} caption="across all campaigns" />
        <MetricCard
          label="Returning customers"
          value={`${totals.returningPercent}%`}
          Icon={Repeat}
          delta={null}
          deltaLabel={null}
          caption={`${formatNumber(totals.returning)} of ${formatNumber(totals.customers)} made 2 or more visits`}
        />
        <MetricCard label="Points earned" value={formatNumber(totals.pointsEarned)} Icon={Sparkles} delta={null} deltaLabel={null} caption={`from ${formatNumber(totals.visits)} visits and bonuses`} />
        <MetricCard
          label="Points redeemed"
          value={formatNumber(totals.pointsRedeemed)}
          Icon={Gift}
          delta={null}
          deltaLabel={null}
          caption={`${formatNumber(totals.rewardsRedeemed)} rewards · ${redeemedShare}% of points earned`}
        />
      </section>

      <WeeklyChart weeks={a.weeks} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <PopularRewards a={a} />
        <CampaignPerformance a={a} />
      </div>
    </div>
  );
}

const weekLabel = (w: WeekBucket) => {
  const fmt = (t: number) => new Date(t).toLocaleDateString("en-KE", { day: "numeric", month: "short" });
  return `${fmt(w.start)} – ${fmt(w.end - 1)}`;
};

function WeeklyChart({ weeks }: { weeks: WeekBucket[] }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const ticks = niceTicks(Math.max(...weeks.map((w) => Math.max(w.visits, w.redemptions)), 0));
  const top = ticks.at(-1) || 1;
  const pct = (v: number) => `${(v / top) * 100}%`;
  const visits = weeks.reduce((s, w) => s + w.visits, 0);
  const redemptions = weeks.reduce((s, w) => s + w.redemptions, 0);

  return (
    <section aria-labelledby="weekly-heading" className="rounded-xl border border-line bg-surface p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="weekly-heading" className="text-base font-semibold text-ink">
            Customer activity over time
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">Visits and rewards redeemed per week, last {weeks.length} weeks</p>
        </div>
        <div className="flex rounded-lg border border-line bg-canvas p-0.5" role="group" aria-label="Chart view">
          {(
            [
              { key: "chart", label: "Chart", Icon: ChartColumn },
              { key: "table", label: "Table", Icon: Table2 },
            ] as const
          ).map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setView(key)}
              aria-pressed={view === key}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
                view === key ? "bg-surface text-ink shadow-card" : "text-muted hover:text-ink",
              )}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <ul className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-muted">
        <li className="flex items-center gap-2">
          <span className="size-2.5 rounded-[3px] bg-chart-earned" aria-hidden="true" />
          Visits <span className="font-semibold text-ink tabular-nums">{formatNumber(visits)}</span>
        </li>
        <li className="flex items-center gap-2">
          <span className="size-2.5 rounded-[3px] bg-chart-redeemed" aria-hidden="true" />
          Rewards redeemed <span className="font-semibold text-ink tabular-nums">{formatNumber(redemptions)}</span>
        </li>
      </ul>

      {view === "table" ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Weekly customer activity</caption>
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted">
                <th scope="col" className="py-2 pr-3 font-medium">Week</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Visits</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Customers who visited</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">New customers</th>
                <th scope="col" className="py-2 pl-3 text-right font-medium">Rewards redeemed</th>
              </tr>
            </thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w.start} className="border-b border-line last:border-0">
                  <th scope="row" className="py-2.5 pr-3 text-left font-medium text-ink">
                    {weekLabel(w)}
                  </th>
                  <td className="px-3 py-2.5 text-right tabular-nums text-ink-soft">{formatNumber(w.visits)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-ink-soft">{formatNumber(w.activeCustomers)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-ink-soft">{formatNumber(w.newCustomers)}</td>
                  <td className="py-2.5 pl-3 text-right tabular-nums text-ink-soft">{formatNumber(w.redemptions)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-5 flex gap-3">
          <div className="relative h-56 w-8 shrink-0 text-right text-[11px] tabular-nums text-faint" aria-hidden="true">
            {ticks.map((t) => (
              <span key={t} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: pct(t) }}>
                {formatNumber(t)}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div className="relative h-56">
              {ticks.map((t) => (
                <div
                  key={t}
                  aria-hidden="true"
                  className={cn("absolute inset-x-0 border-t", t === 0 ? "border-line-strong" : "border-dashed border-line")}
                  style={{ bottom: pct(t) }}
                />
              ))}
              <ul className="absolute inset-0 flex" aria-label="Weekly visits and redemptions">
                {weeks.map((w) => (
                  <li
                    key={w.start}
                    className="flex flex-1 items-end justify-center gap-1"
                    aria-label={`${weekLabel(w)}: ${w.visits} visits by ${w.activeCustomers} customers, ${w.redemptions} rewards redeemed`}
                    title={`${weekLabel(w)}: ${w.visits} visits, ${w.redemptions} rewards redeemed`}
                  >
                    <span
                      className="w-[30%] max-w-7 rounded-t-[4px] bg-chart-earned transition-[height] duration-500 ease-out"
                      style={{ height: w.visits ? `max(${pct(w.visits)}, 3px)` : 0 }}
                    />
                    <span
                      className="w-[30%] max-w-7 rounded-t-[4px] bg-chart-redeemed transition-[height] duration-500 ease-out"
                      style={{ height: w.redemptions ? `max(${pct(w.redemptions)}, 3px)` : 0 }}
                    />
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex pt-2" aria-hidden="true">
              {weeks.map((w) => (
                <span key={w.start} className="flex-1 text-center text-[11px] leading-tight text-muted">
                  {weekLabel(w)}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function PopularRewards({ a }: { a: Analytics }) {
  const max = Math.max(...a.popularRewards.map((r) => r.redemptions), 1);
  return (
    <section aria-labelledby="popular-heading" className="rounded-xl border border-line bg-surface p-5 shadow-card sm:p-6">
      <h2 id="popular-heading" className="text-base font-semibold text-ink">
        Most popular rewards
      </h2>
      <p className="mt-0.5 text-[13px] text-muted">Times each reward has been redeemed</p>
      {a.popularRewards.every((r) => r.redemptions === 0) ? (
        <p className="mt-6 text-sm text-muted">No rewards have been redeemed yet.</p>
      ) : (
        <ol className="mt-5 space-y-4">
          {a.popularRewards.map(({ campaign, redemptions }, i) => (
            <li key={campaign.id} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">
                  <span className="mr-2 text-muted tabular-nums">{i + 1}.</span>
                  <span className="font-medium text-ink">{campaign.reward.name}</span>
                  <span className="text-muted"> · {campaign.name}</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums text-ink">{formatNumber(redemptions)}</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-forest-50" aria-hidden="true">
                <div className="h-full rounded-full bg-chart-redeemed" style={{ width: `${(redemptions / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function CampaignPerformance({ a }: { a: Analytics }) {
  return (
    <section aria-labelledby="performance-heading" className="rounded-xl border border-line bg-surface shadow-card">
      <div className="px-5 pb-4 pt-5 sm:px-6">
        <h2 id="performance-heading" className="text-base font-semibold text-ink">
          Campaign performance
        </h2>
        <p className="mt-0.5 text-[13px] text-muted">Return rate: members who visited at least twice</p>
      </div>
      <div className="hidden overflow-x-auto xl:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Campaign performance</caption>
          <thead>
            <tr className="border-y border-line bg-canvas text-left text-xs text-muted">
              <th scope="col" className="px-6 py-2.5 font-medium">Campaign</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Members</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Visits</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Points issued</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Rewards</th>
              <th scope="col" className="px-6 py-2.5 text-right font-medium">Return rate</th>
            </tr>
          </thead>
          <tbody>
            {a.campaigns.map(({ view, returnRate }) => (
              <tr key={view.campaign.id} className="border-b border-line last:border-0">
                <td className="px-6 py-3">
                  <Link href={ROUTES.campaign(view.campaign.id)} className="font-medium text-ink hover:text-teal-700 hover:underline">
                    {view.campaign.name}
                  </Link>
                  <div className="mt-1">
                    <CampaignStatusBadge lifecycle={view.campaign.lifecycle} />
                  </div>
                </td>
                <td className="px-3 py-3 text-right tabular-nums text-ink-soft">{formatNumber(view.stats.members)}</td>
                <td className="px-3 py-3 text-right tabular-nums text-ink-soft">{formatNumber(view.stats.visits)}</td>
                <td className="px-3 py-3 text-right tabular-nums text-ink-soft">{formatNumber(view.stats.pointsIssued)}</td>
                <td className="px-3 py-3 text-right tabular-nums text-ink-soft">{formatNumber(view.stats.rewardsRedeemed)}</td>
                <td className="px-6 py-3 text-right font-semibold tabular-nums text-ink">{returnRate}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-line border-t border-line xl:hidden">
        {a.campaigns.map(({ view, returnRate }) => (
          <li key={view.campaign.id} className="space-y-2 px-5 py-4">
            <div className="flex items-start justify-between gap-3">
              <Link href={ROUTES.campaign(view.campaign.id)} className="font-medium text-ink hover:underline">
                {view.campaign.name}
              </Link>
              <CampaignStatusBadge lifecycle={view.campaign.lifecycle} />
            </div>
            <dl className="grid grid-cols-3 gap-2 text-[13px]">
              <div>
                <dt className="text-muted">Members</dt>
                <dd className="font-semibold tabular-nums text-ink">{formatNumber(view.stats.members)}</dd>
              </div>
              <div>
                <dt className="text-muted">Rewards</dt>
                <dd className="font-semibold tabular-nums text-ink">{formatNumber(view.stats.rewardsRedeemed)}</dd>
              </div>
              <div>
                <dt className="text-muted">Return rate</dt>
                <dd className="font-semibold tabular-nums text-ink">{returnRate}%</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </section>
  );
}
