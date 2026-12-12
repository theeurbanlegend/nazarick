import { isRedemption, issuedPoints, isVisit, redeemedPoints } from "@/api/ledger";
import type { CampaignLifecycle, CampaignRecord, LoyaltySnapshot } from "@/api/loyalty-model";
import type { LoyaltyEvent } from "@/api/types";
import {
  customerTotals,
  deriveCampaignViews,
  deriveCustomerViews,
  type CampaignView,
  type CustomerView,
} from "./loyalty-derive";

/**
 * Transactions, rewards and analytics figures, derived from the same snapshot
 * and ledger rules as every other screen (see loyalty-derive.ts), so totals
 * here always match the Overview, Campaigns and Customers pages.
 * Pure functions: `now` is passed in.
 */

const DAY_MS = 86_400_000;

// ---------------------------------------------------------------------------
// Transactions

export type TransactionFilter = "ALL" | "EARNED" | "REDEEMED" | "PENDING" | "CONFIRMED" | "FAILED";

export function matchesTransactionFilter(e: LoyaltyEvent, filter: TransactionFilter): boolean {
  switch (filter) {
    case "ALL":
      return true;
    case "EARNED":
      return e.pointsDelta > 0;
    case "REDEEMED":
      return e.type === "REDEEM";
    case "PENDING":
      return e.chainTx.status === "NOT_SUBMITTED" || e.chainTx.status === "PENDING";
    case "CONFIRMED":
      return e.chainTx.status === "CONFIRMED";
    case "FAILED":
      return e.chainTx.status === "FAILED";
  }
}

/** Short, human transaction reference shown to staff, e.g. TX-0042AB. */
export function transactionReference(eventId: string): string {
  return `TX-${eventId.replace(/^evt_(demo_)?/, "").slice(-6).toUpperCase()}`;
}

// ---------------------------------------------------------------------------
// Rewards

export type RewardStatus = "AVAILABLE" | "PAUSED" | "ENDED";

const REWARD_STATUS: Record<CampaignLifecycle, RewardStatus> = {
  ACTIVE: "AVAILABLE",
  PAUSED: "PAUSED",
  COMPLETED: "ENDED",
};

export interface RewardView {
  campaign: CampaignRecord;
  status: RewardStatus;
  redemptions: number;
  pointsRedeemed: number;
  /** Members whose spendable balance covers the reward now. */
  readyNow: number;
  members: number;
}

export function deriveRewards(snapshot: LoyaltySnapshot, now: number): RewardView[] {
  const campaignViews = deriveCampaignViews(snapshot);
  const customers = deriveCustomerViews(snapshot, now);
  return campaignViews.map(({ campaign, stats }) => ({
    campaign,
    status: REWARD_STATUS[campaign.lifecycle],
    redemptions: stats.rewardsRedeemed,
    pointsRedeemed: stats.pointsRedeemed,
    members: stats.members,
    readyNow: customers.filter((c) =>
      c.memberships.some((m) => m.campaign.id === campaign.id && m.progress.rewardsAvailable > 0),
    ).length,
  }));
}

// ---------------------------------------------------------------------------
// Analytics

export interface WeekBucket {
  /** Start of the 7-day window (inclusive). */
  start: number;
  end: number;
  visits: number;
  redemptions: number;
  newCustomers: number;
  activeCustomers: number;
}

export interface CampaignPerformance {
  view: CampaignView;
  /** Members with 2+ visits in this campaign. */
  returningMembers: number;
  returnRate: number;
}

export interface Analytics {
  totals: {
    customers: number;
    returning: number;
    returningPercent: number;
    pointsEarned: number;
    pointsRedeemed: number;
    rewardsRedeemed: number;
    pointsOutstanding: number;
    visits: number;
  };
  weeks: WeekBucket[];
  popularRewards: { campaign: CampaignRecord; redemptions: number }[];
  campaigns: CampaignPerformance[];
  customers: CustomerView[];
}

export const ANALYTICS_WEEKS = 5;

export function deriveAnalytics(snapshot: LoyaltySnapshot, now: number): Analytics {
  const customers = deriveCustomerViews(snapshot, now);
  const ct = customerTotals(customers);
  const campaignViews = deriveCampaignViews(snapshot);
  const { events } = snapshot;

  const firstSeen = new Map<string, number>();
  for (const c of customers) firstSeen.set(c.customer.id, Date.parse(c.joinedAt));

  // Rolling 7-day windows ending now, oldest first.
  const weeks: WeekBucket[] = [];
  for (let w = ANALYTICS_WEEKS - 1; w >= 0; w--) {
    const end = now - w * 7 * DAY_MS;
    const start = end - 7 * DAY_MS;
    const inWeek = events.filter((e) => {
      const t = Date.parse(e.createdAt);
      return t >= start && t < end;
    });
    weeks.push({
      start,
      end,
      visits: inWeek.filter(isVisit).length,
      redemptions: inWeek.filter(isRedemption).length,
      activeCustomers: new Set(inWeek.filter(isVisit).map((e) => e.customerId)).size,
      newCustomers: [...firstSeen.values()].filter((t) => t >= start && t < end).length,
    });
  }

  const membersReturning = new Map<string, Map<string, number>>();
  for (const e of events) {
    if (!isVisit(e)) continue;
    if (!membersReturning.has(e.campaignId)) membersReturning.set(e.campaignId, new Map());
    const m = membersReturning.get(e.campaignId)!;
    m.set(e.customerId, (m.get(e.customerId) ?? 0) + 1);
  }

  return {
    totals: {
      customers: ct.total,
      returning: ct.returning,
      returningPercent: ct.total ? Math.round((ct.returning / ct.total) * 100) : 0,
      pointsEarned: events.reduce((s, e) => s + issuedPoints(e), 0),
      pointsRedeemed: events.reduce((s, e) => s + redeemedPoints(e), 0),
      rewardsRedeemed: events.filter(isRedemption).length,
      pointsOutstanding: ct.pointsOutstanding,
      visits: events.filter(isVisit).length,
    },
    weeks,
    popularRewards: campaignViews
      .map((v) => ({ campaign: v.campaign, redemptions: v.stats.rewardsRedeemed }))
      .sort((a, b) => b.redemptions - a.redemptions),
    campaigns: campaignViews.map((view) => {
      const returningMembers = [...(membersReturning.get(view.campaign.id)?.values() ?? [])].filter((n) => n >= 2).length;
      return {
        view,
        returningMembers,
        returnRate: view.stats.members ? Math.round((returningMembers / view.stats.members) * 100) : 0,
      };
    }),
    customers,
  };
}
