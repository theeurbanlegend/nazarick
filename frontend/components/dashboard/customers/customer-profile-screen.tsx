"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CalendarDays, ExternalLink, Gift, Hourglass, IdCard, Mail, Phone, PlusCircle, ReceiptText, Repeat, SearchX, Sparkles, TicketCheck, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { FilterChips } from "@/components/ui/filter-chips";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { ROUTES } from "@/lib/constants";
import { formatDate, formatNumber, formatPhoneKe } from "@/lib/format";
import type { MembershipView } from "@/lib/loyalty-derive";
import { fetchCustomer } from "@/lib/merchant-store";
import { useSession } from "@/lib/session";
import { useResource } from "@/lib/use-resource";
import { ActivityList } from "../activity-list";
import { CampaignStatusBadge } from "../campaigns/campaign-meta";
import { CustomerAvatar } from "../overview/customer-avatar";
import { MetricCard } from "../overview/metric-card";
import { CustomerStatusBadge } from "./customer-status-badge";

type HistoryFilter = "ALL" | "EARNED" | "REDEEMED";

function BackLink() {
  return (
    <Link href={ROUTES.customers} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline">
      <ArrowLeft className="size-4" aria-hidden="true" />
      Customers
    </Link>
  );
}

function ProfileSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading customer">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-36 w-full rounded-xl" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-32 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-40 w-full rounded-xl" />
      <Skeleton className="h-72 w-full rounded-xl" />
    </div>
  );
}

function MembershipProgress({ m, customerId, customerCode }: { m: MembershipView; customerId: string; customerCode: string }) {
  const { progress, campaign } = m;
  const ready = progress.rewardsAvailable > 0;
  const toGo = progress.threshold - progress.current;
  return (
    <li className="space-y-3 p-5 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={ROUTES.campaign(campaign.id)} className="font-semibold text-ink hover:text-teal-700 hover:underline">
            {campaign.name}
          </Link>
          <p className="mt-0.5 text-[13px] text-muted">
            {formatNumber(m.balance)} points{m.pending > 0 ? ` (${formatNumber(m.pending)} confirming)` : ""} ·{" "}
            {formatNumber(m.visits)} visits · joined {formatDate(m.joinedAt)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {ready ? (
            <Badge tone="accent">
              <Gift aria-hidden="true" />
              Reward ready{progress.rewardsAvailable > 1 ? ` ×${progress.rewardsAvailable}` : ""}
            </Badge>
          ) : null}
          <CampaignStatusBadge lifecycle={campaign.lifecycle} />
        </div>
      </div>
      <ProgressBar
        value={progress.current}
        max={progress.threshold}
        tone={ready ? "lime" : "teal"}
        label={`${campaign.name}: ${progress.current} of ${progress.threshold} points towards ${campaign.reward.name}`}
      />
      <p className="flex justify-between gap-3 text-[13px]">
        <span className="text-ink-soft">
          {ready ? (
            <>
              <span className="font-semibold text-forest-800">{campaign.reward.name}</span> can be redeemed now
            </>
          ) : (
            <>
              <span className="font-semibold text-ink">{formatNumber(toGo)} more points</span> to {campaign.reward.name}
            </>
          )}
        </span>
        <span className="shrink-0 tabular-nums text-muted">
          {formatNumber(progress.current)} / {formatNumber(progress.threshold)}
        </span>
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-[13px]">
        {ready && campaign.lifecycle === "ACTIVE" ? (
          <Link href={ROUTES.redeemFor(customerId)} className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline">
            <TicketCheck className="size-3.5" aria-hidden="true" />
            Redeem {campaign.reward.name}
          </Link>
        ) : null}
        <a
          href={ROUTES.portal(campaign.id, customerCode)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline"
        >
          <ExternalLink className="size-3.5" aria-hidden="true" />
          Open customer&apos;s loyalty card
        </a>
      </div>
    </li>
  );
}

export function CustomerProfileScreen() {
  const { customerId } = useParams<{ customerId: string }>();
  const { business } = useSession();
  const businessId = business?.id;
  const loader = useMemo(
    () => (businessId && customerId ? () => fetchCustomer(businessId, decodeURIComponent(customerId)) : null),
    [businessId, customerId],
  );
  const { state, retry, retrying } = useResource(loader);
  const [filter, setFilter] = useState<HistoryFilter>("ALL");

  if (state.status === "loading") return <ProfileSkeleton />;

  if (state.status === "error") {
    return (
      <div className="space-y-6">
        <BackLink />
        {state.notFound ? (
          <section className="rounded-xl border border-line bg-surface shadow-card">
            <EmptyState
              Icon={SearchX}
              title="Customer not found"
              description="This customer isn't in any of your campaigns, or the link is wrong."
              action={
                <Link href={ROUTES.customers} className={buttonVariants({ variant: "secondary" })}>
                  Back to customers
                </Link>
              }
            />
          </section>
        ) : (
          <ErrorState title="We couldn't load this customer" message={state.message} onRetry={() => void retry()} retrying={retrying} />
        )}
      </div>
    );
  }

  const { view, events, campaigns, now } = state.data;
  const { customer } = view;
  const campaignNames = new Map(campaigns.map((c) => [c.id, c.name]));
  const history = events.filter((e) =>
    filter === "ALL" ? true : filter === "EARNED" ? e.pointsDelta > 0 : e.type === "REDEEM",
  );
  const earnedCount = events.filter((e) => e.pointsDelta > 0).length;
  const redeemedCount = events.filter((e) => e.type === "REDEEM").length;

  return (
    <div className="space-y-6 animate-fade-up">
      <BackLink />

      <section className="rounded-xl border border-line bg-surface p-5 shadow-card sm:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <CustomerAvatar id={customer.id} name={customer.name} className="size-14 text-base" />
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-semibold tracking-[-0.025em] text-ink">{customer.name}</h1>
                <CustomerStatusBadge status={view.status} />
              </div>
              <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-ink-soft">
                {customer.phone ? (
                  <li className="flex items-center gap-1.5">
                    <Phone className="size-4 text-faint" aria-hidden="true" />
                    <span className="sr-only">Phone: </span>
                    <a href={`tel:${customer.phone}`} className="hover:text-teal-700 hover:underline">
                      {formatPhoneKe(customer.phone)}
                    </a>
                  </li>
                ) : null}
                {customer.email ? (
                  <li className="flex min-w-0 items-center gap-1.5">
                    <Mail className="size-4 shrink-0 text-faint" aria-hidden="true" />
                    <span className="sr-only">Email: </span>
                    <a href={`mailto:${customer.email}`} className="truncate hover:text-teal-700 hover:underline">
                      {customer.email}
                    </a>
                  </li>
                ) : null}
                <li className="flex items-center gap-1.5">
                  <IdCard className="size-4 text-faint" aria-hidden="true" />
                  <span className="sr-only">Customer code: </span>
                  <span className="font-mono">{customer.customerCode}</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CalendarDays className="size-4 text-faint" aria-hidden="true" />
                  Member since <time dateTime={view.joinedAt}>{formatDate(view.joinedAt)}</time>
                </li>
              </ul>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row md:shrink-0">
            {view.memberships.some((m) => m.progress.rewardsAvailable > 0 && m.campaign.lifecycle === "ACTIVE") ? (
              <Link href={ROUTES.redeemFor(customer.id)} className={buttonVariants({ variant: "secondary", size: "lg" })}>
                <TicketCheck aria-hidden="true" />
                Redeem reward
              </Link>
            ) : null}
            <Link href={ROUTES.earnFor(customer.id)} className={buttonVariants({ variant: "accent", size: "lg" })}>
              <PlusCircle aria-hidden="true" />
              Record purchase / award points
            </Link>
          </div>
        </div>
      </section>

      <section aria-label="Customer figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Current balance"
          value={formatNumber(view.balance)}
          Icon={view.pending > 0 ? Hourglass : Wallet}
          delta={null}
          deltaLabel={null}
          caption={view.pending > 0 ? `${formatNumber(view.pending)} confirming · ${formatNumber(view.spendable)} spendable` : "points across campaigns"}
        />
        <MetricCard
          label="Total visits"
          value={formatNumber(view.visits)}
          Icon={Repeat}
          delta={null}
          deltaLabel={null}
          caption={view.visits >= 2 ? "returning customer" : "first-time visitor"}
        />
        <MetricCard label="Total points earned" value={formatNumber(view.earned)} Icon={Sparkles} delta={null} deltaLabel={null} caption="including bonus points" />
        <MetricCard label="Rewards redeemed" value={formatNumber(view.rewardsRedeemed)} Icon={Gift} delta={null} deltaLabel={null} caption="since joining" />
      </section>

      <section aria-labelledby="progress-heading" className="rounded-xl border border-line bg-surface shadow-card">
        <div className="px-5 pb-1 pt-5 sm:px-6">
          <h2 id="progress-heading" className="text-base font-semibold text-ink">
            Progress towards the next reward
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">
            {view.memberships.length === 1 ? "One campaign" : `${view.memberships.length} campaigns`}
          </p>
        </div>
        <ul className="divide-y divide-line">
          {view.memberships.map((m) => (
            <MembershipProgress key={m.membershipId} m={m} customerId={customer.id} customerCode={customer.customerCode} />
          ))}
        </ul>
      </section>

      <section aria-labelledby="history-heading" className="rounded-xl border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3 px-5 pb-4 pt-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 id="history-heading" className="text-base font-semibold text-ink">
              Loyalty activity
            </h2>
            <p className="mt-0.5 text-[13px] text-muted">Points earned and rewards redeemed, newest first</p>
          </div>
          <FilterChips
            label="Filter activity"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "ALL", label: "All", count: events.length },
              { value: "EARNED", label: "Earned", count: earnedCount },
              { value: "REDEEMED", label: "Redeemed", count: redeemedCount },
            ]}
          />
        </div>
        {history.length === 0 ? (
          <EmptyState
            Icon={ReceiptText}
            title={filter === "REDEEMED" ? "No rewards redeemed yet" : "No activity yet"}
            description={
              filter === "REDEEMED"
                ? "When this customer redeems a reward, it will show up here."
                : "Visits and bonus points will show up here."
            }
          />
        ) : (
          <ActivityList events={history} now={now} campaignNames={campaignNames} caption={`Loyalty activity for ${customer.name}`} />
        )}
      </section>
    </div>
  );
}
