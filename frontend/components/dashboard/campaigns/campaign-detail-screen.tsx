"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CircleDollarSign, Gift, ListChecks, Pause, Pencil, Play, QrCode, ReceiptText, SearchX, Sparkles, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ROUTES } from "@/lib/constants";
import { formatDate, formatNumber } from "@/lib/format";
import { fetchCampaign } from "@/lib/merchant-store";
import { useSession } from "@/lib/session";
import { useResource } from "@/lib/use-resource";
import { ActivityList } from "../activity-list";
import { MetricCard } from "../overview/metric-card";
import { CampaignEditSheet } from "./campaign-edit-sheet";
import { CampaignStatusBadge, categoryLabel, ruleLines } from "./campaign-meta";
import { CampaignQr } from "./campaign-qr";
import { useCampaignLifecycle } from "./use-campaign-lifecycle";

const ACTIVITY_LIMIT = 10;

function Panel({ title, Icon, children, className }: { title: string; Icon: typeof Gift; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-line bg-surface shadow-card ${className ?? ""}`}>
      <h2 className="flex items-center gap-2 border-b border-line px-5 py-3.5 text-base font-semibold text-ink sm:px-6">
        <Icon className="size-4 text-forest-700" aria-hidden="true" />
        {title}
      </h2>
      <div className="p-5 sm:px-6">{children}</div>
    </section>
  );
}

function BackLink() {
  return (
    <Link href={ROUTES.campaigns} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline">
      <ArrowLeft className="size-4" aria-hidden="true" />
      Campaigns
    </Link>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading campaign">
      <Skeleton className="h-4 w-24" />
      <div className="space-y-2">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-32 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Skeleton className="h-80 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    </div>
  );
}

export function CampaignDetailScreen() {
  const { campaignId } = useParams<{ campaignId: string }>();
  const { business } = useSession();
  const businessId = business?.id;
  const loader = useMemo(
    () => (businessId && campaignId ? () => fetchCampaign(businessId, decodeURIComponent(campaignId)) : null),
    [businessId, campaignId],
  );
  const { state, retry, retrying, refresh } = useResource(loader);
  const { pendingId, setLifecycle } = useCampaignLifecycle(refresh);
  const [editing, setEditing] = useState(false);

  if (state.status === "loading") return <DetailSkeleton />;

  if (state.status === "error") {
    return (
      <div className="space-y-6">
        <BackLink />
        {state.notFound ? (
          <section className="rounded-xl border border-line bg-surface shadow-card">
            <EmptyState
              Icon={SearchX}
              title="Campaign not found"
              description="It may have been removed, or the link is wrong. Your other campaigns are still on the Campaigns page."
              action={
                <Link href={ROUTES.campaigns} className={buttonVariants({ variant: "secondary" })}>
                  Back to campaigns
                </Link>
              }
            />
          </section>
        ) : (
          <ErrorState title="We couldn't load this campaign" message={state.message} onRetry={() => void retry()} retrying={retrying} />
        )}
      </div>
    );
  }

  const { view, events, now } = state.data;
  const { campaign, stats } = view;
  const busy = pendingId === campaign.id;
  const recent = events.slice(0, ACTIVITY_LIMIT);

  return (
    <div className="space-y-6 animate-fade-up">
      <BackLink />

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-[1.75rem]">{campaign.name}</h1>
            <CampaignStatusBadge lifecycle={campaign.lifecycle} size="md" />
          </div>
          <p className="text-[15px] leading-6 text-muted">
            Created <time dateTime={campaign.createdAt}>{formatDate(campaign.createdAt)}</time> · Join code{" "}
            <span className="font-mono font-medium text-ink-soft">{campaign.joinCode}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button variant="secondary" onClick={() => setEditing(true)}>
            <Pencil aria-hidden="true" />
            Edit
          </Button>
          {campaign.lifecycle === "ACTIVE" ? (
            <Button variant="secondary" loading={busy} loadingText="Pausing…" onClick={() => void setLifecycle(campaign, "PAUSED")}>
              <Pause aria-hidden="true" />
              Pause
            </Button>
          ) : null}
          {campaign.lifecycle === "PAUSED" ? (
            <Button variant="accent" loading={busy} loadingText="Resuming…" onClick={() => void setLifecycle(campaign, "ACTIVE")}>
              <Play aria-hidden="true" />
              Resume
            </Button>
          ) : null}
          <Link href={ROUTES.campaignCustomers(campaign.id)} className={buttonVariants()}>
            <Users aria-hidden="true" />
            View enrolled customers
          </Link>
        </div>
      </div>

      {campaign.lifecycle === "PAUSED" ? (
        <p role="status" className="rounded-lg border border-warning-500/30 bg-warning-50 px-4 py-3 text-sm text-warning-700">
          This campaign is paused. Customers keep their points, but can&apos;t earn or redeem until you resume it.
        </p>
      ) : null}
      {campaign.lifecycle === "COMPLETED" ? (
        <p role="status" className="rounded-lg border border-line bg-subtle px-4 py-3 text-sm text-ink-soft">
          This campaign has ended. Its history stays here for your records.
        </p>
      ) : null}

      <section aria-label="Campaign figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Enrolled customers" value={formatNumber(stats.members)} Icon={Users} delta={null} deltaLabel={null} caption={`${formatNumber(stats.visits)} visits recorded`} />
        <MetricCard label="Points issued" value={formatNumber(stats.pointsIssued)} Icon={Sparkles} delta={null} deltaLabel={null} caption="including bonus points" />
        <MetricCard label="Rewards redeemed" value={formatNumber(stats.rewardsRedeemed)} Icon={Gift} delta={null} deltaLabel={null} caption={`${formatNumber(stats.pointsRedeemed)} points used`} />
        <MetricCard label="Points outstanding" value={formatNumber(stats.pointsOutstanding)} Icon={Wallet} delta={null} deltaLabel={null} caption="held by customers" />
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <Panel title="Campaign overview" Icon={ListChecks}>
            <p className="text-[15px] leading-6 text-ink-soft">{campaign.description}</p>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted">Category</dt>
                <dd className="mt-0.5 text-sm font-medium text-ink">{categoryLabel(campaign.category)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Last updated</dt>
                <dd className="mt-0.5 text-sm font-medium text-ink">{formatDate(campaign.updatedAt)}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted">Terms and conditions</dt>
                <dd className="mt-0.5 whitespace-pre-line text-sm text-ink">{campaign.terms ?? "None"}</dd>
              </div>
            </dl>
          </Panel>

          <div className="grid gap-6 md:grid-cols-2">
            <Panel title="Earning rules" Icon={CircleDollarSign}>
              <ul className="space-y-2 text-sm text-ink">
                {ruleLines(campaign.rules).map((line) => (
                  <li key={line} className="flex gap-2">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-teal-600" aria-hidden="true" />
                    {line}
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title="Reward" Icon={Gift}>
              <div className="flex gap-4">
                {campaign.reward.imageDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local data URL
                  <img src={campaign.reward.imageDataUrl} alt={campaign.reward.name} className="size-16 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-lime-200 text-forest-800">
                    <Gift className="size-6" aria-hidden="true" />
                  </span>
                )}
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{campaign.reward.name}</p>
                  {campaign.reward.description ? <p className="mt-0.5 text-sm text-muted">{campaign.reward.description}</p> : null}
                  <p className="mt-2 text-sm font-medium text-forest-700">{formatNumber(campaign.rewardThreshold)} points to redeem</p>
                </div>
              </div>
            </Panel>
          </div>
        </div>

        <Panel title="Join QR code" Icon={QrCode}>
          <CampaignQr campaignName={campaign.name} joinCode={campaign.joinCode} joinUrl={campaign.joinUrl} />
        </Panel>
      </div>

      <section aria-labelledby="campaign-activity-heading" className="rounded-xl border border-line bg-surface shadow-card">
        <div className="px-5 pb-3 pt-5 sm:px-6">
          <h2 id="campaign-activity-heading" className="text-base font-semibold text-ink">
            Recent campaign activity
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">
            {events.length > ACTIVITY_LIMIT
              ? `Latest ${ACTIVITY_LIMIT} of ${formatNumber(events.length)} visits and redemptions`
              : "Visits and redemptions in this campaign"}
          </p>
        </div>
        {recent.length === 0 ? (
          <EmptyState
            Icon={ReceiptText}
            title="No activity yet"
            description="Share the join link or put the QR code on your counter. Visits will show up here."
          />
        ) : (
          <ActivityList events={recent} now={now} showCustomer caption={`Recent activity in ${campaign.name}`} />
        )}
      </section>

      <CampaignEditSheet
        key={editing ? campaign.updatedAt : "closed"}
        campaign={editing ? campaign : null}
        members={stats.members}
        onClose={() => setEditing(false)}
        onSaved={refresh}
      />
    </div>
  );
}
