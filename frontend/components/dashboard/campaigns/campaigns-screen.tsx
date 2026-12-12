"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { Megaphone, Plus, SearchX, Sparkles, Users, Zap } from "lucide-react";
import type { CampaignLifecycle } from "@/api/loyalty-model";
import { buttonVariants } from "@/components/ui/button-variants";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { FilterChips } from "@/components/ui/filter-chips";
import { PageHeader } from "@/components/ui/page-header";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { ROUTES } from "@/lib/constants";
import { formatDate, formatNumber } from "@/lib/format";
import { campaignTotals, type CampaignView } from "@/lib/loyalty-derive";
import { fetchCampaigns } from "@/lib/merchant-store";
import { useResource } from "@/lib/use-resource";
import { useSession } from "@/lib/session";
import { ListSkeleton } from "../list-skeleton";
import { MetricCard } from "../overview/metric-card";
import { CampaignActionsMenu } from "./campaign-actions-menu";
import { CampaignEditSheet } from "./campaign-edit-sheet";
import { CampaignStatusBadge, ruleShort } from "./campaign-meta";
import { useCampaignLifecycle } from "./use-campaign-lifecycle";

type StatusFilter = "ALL" | CampaignLifecycle;
type SortKey = "newest" | "oldest" | "name" | "members" | "points";

const SORTS: Record<SortKey, { label: string; compare: (a: CampaignView, b: CampaignView) => number }> = {
  newest: { label: "Newest first", compare: (a, b) => b.campaign.createdAt.localeCompare(a.campaign.createdAt) },
  oldest: { label: "Oldest first", compare: (a, b) => a.campaign.createdAt.localeCompare(b.campaign.createdAt) },
  name: { label: "Name (A–Z)", compare: (a, b) => a.campaign.name.localeCompare(b.campaign.name) },
  members: { label: "Most customers", compare: (a, b) => b.stats.members - a.stats.members },
  points: { label: "Most points issued", compare: (a, b) => b.stats.pointsIssued - a.stats.pointsIssued },
};

export function CampaignsScreen() {
  const { business } = useSession();
  const businessId = business?.id;
  const loader = useMemo(() => (businessId ? () => fetchCampaigns(businessId) : null), [businessId]);
  const { state, retry, retrying, refresh } = useResource(loader);
  const { pendingId, setLifecycle } = useCampaignLifecycle(refresh);

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [sort, setSort] = useState<SortKey>("newest");
  const [editing, setEditing] = useState<CampaignView | null>(null);

  const clearFilters = useCallback(() => {
    setQuery("");
    setStatus("ALL");
  }, []);

  const header = (
    <PageHeader
      title="Campaigns"
      description="Manage your loyalty programmes and reward your returning customers."
      actions={
        <Link href={ROUTES.newCampaign} className={buttonVariants()}>
          <Plus aria-hidden="true" />
          Create campaign
        </Link>
      }
    />
  );

  if (state.status === "loading") return <ListSkeleton header={header} label="Loading your campaigns" />;
  if (state.status === "error") {
    return (
      <div className="space-y-6">
        {header}
        <ErrorState title="We couldn't load your campaigns" message={state.message} onRetry={() => void retry()} retrying={retrying} />
      </div>
    );
  }

  const { views, events, joins } = state.data;
  const totals = campaignTotals(views, events, joins);
  const count = (s: CampaignLifecycle) => views.filter((v) => v.campaign.lifecycle === s).length;
  const q = query.trim().toLowerCase();
  const visible = views
    .filter((v) => status === "ALL" || v.campaign.lifecycle === status)
    .filter(
      (v) =>
        !q ||
        v.campaign.name.toLowerCase().includes(q) ||
        v.campaign.description.toLowerCase().includes(q) ||
        v.campaign.joinCode.toLowerCase().includes(q),
    )
    .sort(SORTS[sort].compare);

  const menu = (v: CampaignView) => (
    <CampaignActionsMenu
      campaign={v.campaign}
      busy={pendingId === v.campaign.id}
      onEdit={() => setEditing(v)}
      onSetLifecycle={(l) => void setLifecycle(v.campaign, l)}
    />
  );

  return (
    <div className="space-y-6 animate-fade-up">
      {header}

      <section aria-label="Campaign summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Total campaigns" value={formatNumber(totals.total)} Icon={Megaphone} delta={null} deltaLabel={null} caption={`${count("COMPLETED")} completed`} />
        <MetricCard label="Active campaigns" value={formatNumber(totals.active)} Icon={Zap} delta={null} deltaLabel={null} caption={`${count("PAUSED")} paused`} />
        <MetricCard label="Participating customers" value={formatNumber(totals.participants)} Icon={Users} delta={null} deltaLabel={null} caption="across all campaigns" />
        <MetricCard label="Total points issued" value={formatNumber(totals.pointsIssued)} Icon={Sparkles} delta={null} deltaLabel={null} caption="including bonus points" />
      </section>

      {views.length === 0 ? (
        <section className="rounded-xl border border-line bg-surface shadow-card">
          <EmptyState
            Icon={Megaphone}
            title="No campaigns yet"
            description="Create your first campaign to start rewarding visits. Customers join by scanning its QR code."
            action={
              <Link href={ROUTES.newCampaign} className={buttonVariants()}>
                <Plus aria-hidden="true" />
                Create campaign
              </Link>
            }
          />
        </section>
      ) : (
        <section aria-labelledby="campaign-list-heading" className="rounded-xl border border-line bg-surface shadow-card">
          <h2 id="campaign-list-heading" className="sr-only">
            Campaign list
          </h2>
          <div className="flex flex-col gap-3 border-b border-line p-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
            <FilterChips
              label="Filter by status"
              value={status}
              onChange={setStatus}
              options={[
                { value: "ALL", label: "All", count: views.length },
                { value: "ACTIVE", label: "Active", count: count("ACTIVE") },
                { value: "PAUSED", label: "Paused", count: count("PAUSED") },
                { value: "COMPLETED", label: "Completed", count: count("COMPLETED") },
              ]}
            />
            <div className="flex flex-col gap-3 sm:flex-row">
              <SearchInput label="Search campaigns" placeholder="Search name or code" value={query} onValueChange={setQuery} className="sm:w-64" />
              <div className="sm:w-48">
                <Select aria-label="Sort campaigns" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                  {Object.entries(SORTS).map(([key, s]) => (
                    <option key={key} value={key}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </div>

          {visible.length === 0 ? (
            <EmptyState
              Icon={SearchX}
              title="No campaigns match"
              description="Try a different search or status."
              action={
                <Button variant="secondary" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <>
              {/* lg+: table */}
              <div className="hidden lg:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line bg-canvas text-left text-xs text-muted">
                      <th scope="col" className="px-6 py-2.5 font-medium">Campaign</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Customers</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Points issued</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Reward at</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Created</th>
                      <th scope="col" className="px-6 py-2.5 text-right font-medium">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((v) => (
                      <tr key={v.campaign.id} className="border-b border-line transition-colors last:border-0 hover:bg-canvas/70">
                        <td className="max-w-sm px-6 py-3.5">
                          <Link href={ROUTES.campaign(v.campaign.id)} className="font-semibold text-ink hover:text-teal-700 hover:underline">
                            {v.campaign.name}
                          </Link>
                          <p className="mt-0.5 line-clamp-1 text-[13px] text-muted">{v.campaign.description}</p>
                          <p className="mt-0.5 text-xs text-faint">
                            {ruleShort(v.campaign.rules)} · <span className="font-mono">{v.campaign.joinCode}</span>
                          </p>
                        </td>
                        <td className="px-3 py-3.5">
                          <CampaignStatusBadge lifecycle={v.campaign.lifecycle} />
                        </td>
                        <td className="px-3 py-3.5 text-right font-medium tabular-nums text-ink">{formatNumber(v.stats.members)}</td>
                        <td className="px-3 py-3.5 text-right font-medium tabular-nums text-ink">{formatNumber(v.stats.pointsIssued)}</td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-right tabular-nums text-ink-soft">
                          {formatNumber(v.campaign.rewardThreshold)} pts
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-muted">
                          <time dateTime={v.campaign.createdAt}>{formatDate(v.campaign.createdAt)}</time>
                        </td>
                        <td className="px-6 py-3.5 text-right">{menu(v)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* < lg: cards */}
              <ul className="divide-y divide-line lg:hidden">
                {visible.map((v) => (
                  <li key={v.campaign.id} className="space-y-3 px-4 py-4 sm:px-6">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={ROUTES.campaign(v.campaign.id)} className="font-semibold text-ink hover:text-teal-700 hover:underline">
                          {v.campaign.name}
                        </Link>
                        <p className="mt-0.5 line-clamp-2 text-[13px] text-muted">{v.campaign.description}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <CampaignStatusBadge lifecycle={v.campaign.lifecycle} />
                        {menu(v)}
                      </div>
                    </div>
                    <dl className="grid grid-cols-3 gap-3">
                      <div>
                        <dt className="text-xs text-muted">Customers</dt>
                        <dd className="mt-0.5 font-semibold tabular-nums text-ink">{formatNumber(v.stats.members)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">Points issued</dt>
                        <dd className="mt-0.5 font-semibold tabular-nums text-ink">{formatNumber(v.stats.pointsIssued)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">Reward at</dt>
                        <dd className="mt-0.5 font-semibold tabular-nums text-ink">{formatNumber(v.campaign.rewardThreshold)} pts</dd>
                      </div>
                    </dl>
                    <p className="text-xs text-faint">
                      Created <time dateTime={v.campaign.createdAt}>{formatDate(v.campaign.createdAt)}</time> ·{" "}
                      <span className="font-mono">{v.campaign.joinCode}</span>
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <CampaignEditSheet
        key={editing?.campaign.id ?? "none"}
        campaign={editing?.campaign ?? null}
        members={editing?.stats.members ?? 0}
        onClose={() => setEditing(null)}
        onSaved={refresh}
      />
    </div>
  );
}
