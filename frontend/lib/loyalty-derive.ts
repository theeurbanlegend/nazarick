import { balanceOf, isRedemption, issuedPoints, isVisit, redeemedPoints } from "@/api/ledger";
import type { CampaignRecord, CustomerRecord, LoyaltySnapshot } from "@/api/loyalty-model";
import type { LoyaltyEvent } from "@/api/types";

/**
 * Figures for the campaign and customer screens, derived from loyalty events.
 * The definitions match lib/dashboard-metrics.ts and the mock overview, so the
 * same dataset gives the same numbers on every page:
 * - points issued = credited positive deltas (visits and adjustments; an earn
 *   whose Cardano record FAILED is never credited, see api/ledger.ts)
 * - balance / points outstanding = issued − redeemed; of that, only confirmed
 *   points are spendable (ledger decision b)
 * - a visit = a credited EARN event; returning = 2+ visits
 * Pure functions: `now` is always passed in.
 */

const DAY_MS = 86_400_000;
export const ACTIVE_WINDOW_DAYS = 30;

export interface CampaignStats {
  members: number;
  visits: number;
  pointsIssued: number;
  pointsRedeemed: number;
  rewardsRedeemed: number;
  pointsOutstanding: number;
}

export interface CampaignView {
  campaign: CampaignRecord;
  stats: CampaignStats;
}

export interface RewardProgress {
  /** Balance towards the next reward (the full threshold when one is ready). */
  current: number;
  threshold: number;
  percent: number;
  rewardsAvailable: number;
}

export interface MembershipView {
  membershipId: string;
  campaign: CampaignRecord;
  /** Total balance (spendable + pending). */
  balance: number;
  pending: number;
  spendable: number;
  earned: number;
  visits: number;
  rewardsRedeemed: number;
  joinedAt: string;
  lastActivityAt: string;
  progress: RewardProgress;
}

export type CustomerStatus = "ACTIVE" | "INACTIVE";

export interface CustomerView {
  customer: CustomerRecord;
  /** Total balance across campaigns (spendable + pending). */
  balance: number;
  pending: number;
  spendable: number;
  earned: number;
  visits: number;
  rewardsRedeemed: number;
  joinedAt: string;
  lastVisitAt: string | null;
  lastActivityAt: string;
  status: CustomerStatus;
  memberships: MembershipView[];
}

const issued = issuedPoints;
const redeemed = redeemedPoints;

function emptyStats(): CampaignStats {
  return { members: 0, visits: 0, pointsIssued: 0, pointsRedeemed: 0, rewardsRedeemed: 0, pointsOutstanding: 0 };
}

export function deriveCampaignViews({ campaigns, events, memberships }: LoyaltySnapshot): CampaignView[] {
  const stats = new Map(campaigns.map((c) => [c.id, emptyStats()]));
  const members = new Map(campaigns.map((c) => [c.id, new Set<string>()]));
  for (const m of memberships) members.get(m.campaignId)?.add(m.customerId);
  for (const e of events) {
    const s = stats.get(e.campaignId);
    if (!s) continue;
    members.get(e.campaignId)!.add(e.customerId);
    s.pointsIssued += issued(e);
    s.pointsRedeemed += redeemed(e);
    if (isVisit(e)) s.visits += 1;
    if (isRedemption(e)) s.rewardsRedeemed += 1;
  }
  return campaigns.map((campaign) => {
    const s = stats.get(campaign.id)!;
    s.members = members.get(campaign.id)!.size;
    s.pointsOutstanding = s.pointsIssued - s.pointsRedeemed;
    return { campaign, stats: s };
  });
}

export function campaignTotals(views: CampaignView[], events: LoyaltyEvent[], joins: { customerId: string }[] = []) {
  return {
    total: views.length,
    active: views.filter((v) => v.campaign.lifecycle === "ACTIVE").length,
    /** Distinct customers across all campaigns (someone in two campaigns counts once). */
    participants: new Set([...events, ...joins].map((e) => e.customerId)).size,
    pointsIssued: views.reduce((sum, v) => sum + v.stats.pointsIssued, 0),
  };
}

export function rewardProgress(balance: number, threshold: number): RewardProgress {
  const safe = Math.max(threshold, 1);
  const rewardsAvailable = Math.floor(Math.max(balance, 0) / safe);
  const current = rewardsAvailable > 0 ? safe : Math.max(balance, 0) % safe;
  return { current, threshold: safe, percent: Math.round((current / safe) * 100), rewardsAvailable };
}

export function deriveCustomerViews(
  { campaigns, customers, events, memberships: joins }: LoyaltySnapshot,
  now: number,
): CustomerView[] {
  const campaignById = new Map(campaigns.map((c) => [c.id, c]));
  const byCustomer = new Map<string, LoyaltyEvent[]>();
  for (const e of events) {
    if (!byCustomer.has(e.customerId)) byCustomer.set(e.customerId, []);
    byCustomer.get(e.customerId)!.push(e);
  }
  const activeSince = now - ACTIVE_WINDOW_DAYS * DAY_MS;

  const views: CustomerView[] = [];
  for (const customer of customers) {
    const own = byCustomer.get(customer.id) ?? [];
    const ownJoins = joins.filter((m) => m.customerId === customer.id);
    if (own.length === 0 && ownJoins.length === 0) continue;

    const memberships = new Map<string, { campaignId: string; joinedAt: string; events: LoyaltyEvent[] }>();
    for (const m of ownJoins) memberships.set(m.id, { campaignId: m.campaignId, joinedAt: m.joinedAt, events: [] });
    for (const e of own) {
      const entry = memberships.get(e.membershipId) ?? { campaignId: e.campaignId, joinedAt: e.createdAt, events: [] };
      entry.events.push(e);
      if (e.createdAt < entry.joinedAt) entry.joinedAt = e.createdAt;
      memberships.set(e.membershipId, entry);
    }
    const membershipViews: MembershipView[] = [];
    for (const [membershipId, m] of memberships) {
      const campaign = campaignById.get(m.campaignId);
      if (!campaign) continue;
      const list = m.events;
      const balance = balanceOf(list);
      membershipViews.push({
        membershipId,
        campaign,
        balance: balance.total,
        pending: balance.pending,
        spendable: balance.spendable,
        earned: list.reduce((s, e) => s + issued(e), 0),
        visits: list.filter(isVisit).length,
        rewardsRedeemed: list.filter(isRedemption).length,
        joinedAt: m.joinedAt,
        lastActivityAt: list[0]?.createdAt ?? m.joinedAt,
        progress: rewardProgress(balance.spendable, campaign.rewardThreshold),
      });
    }
    membershipViews.sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));

    const joinedAt = membershipViews.reduce((min, m) => (m.joinedAt < min ? m.joinedAt : min), membershipViews[0]?.joinedAt ?? "");
    const lastActivityAt = membershipViews.reduce(
      (max, m) => (m.lastActivityAt > max ? m.lastActivityAt : max),
      joinedAt,
    );
    const total = balanceOf(own);
    views.push({
      customer,
      balance: total.total,
      pending: total.pending,
      spendable: total.spendable,
      earned: own.reduce((s, e) => s + issued(e), 0),
      visits: own.filter(isVisit).length,
      rewardsRedeemed: own.filter(isRedemption).length,
      joinedAt,
      lastVisitAt: own.find(isVisit)?.createdAt ?? null,
      lastActivityAt,
      status: Date.parse(lastActivityAt) >= activeSince ? "ACTIVE" : "INACTIVE",
      memberships: membershipViews,
    });
  }
  return views;
}

export function customerTotals(views: CustomerView[]) {
  return {
    total: views.length,
    active: views.filter((v) => v.status === "ACTIVE").length,
    returning: views.filter((v) => v.visits >= 2).length,
    pointsOutstanding: views.reduce((sum, v) => sum + v.balance, 0),
  };
}
