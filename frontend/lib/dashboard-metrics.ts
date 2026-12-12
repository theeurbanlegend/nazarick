import type { Campaign, LoyaltyEvent } from "@/api/types";

/**
 * Figures the dashboard needs that the API doesn't return directly, derived
 * from GET /loyalty/events. Pure functions: `now` is always passed in.
 */

const DAY_MS = 86_400_000;

export interface DayActivity {
  /** Local start-of-day timestamp. */
  date: number;
  earned: number;
  redeemed: number;
  visits: number;
  redemptions: number;
}

export interface Comparison {
  /** Signed change; null when there's nothing to compare against. */
  delta: number | null;
  /** How `delta` reads, e.g. "+18%" or "+3". */
  label: string | null;
  caption: string;
}

export interface DashboardMetrics {
  totalCustomers: number;
  newCustomersThisWeek: number;
  pointsIssued: number;
  pointsIssuedChange: Comparison;
  rewardsRedeemed: number;
  rewardsRedeemedChange: Comparison;
  returningCustomers: number;
  returningRate: number | null;
  returningChange: Comparison;
  week: DayActivity[];
  perCampaign: Record<string, { pointsIssued: number; redemptions: number; members: number }>;
}

function startOfDay(t: number) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

const isVisit = (e: LoyaltyEvent) => e.type === "EARN";
const isRedemption = (e: LoyaltyEvent) => e.type === "REDEEM";
const issued = (e: LoyaltyEvent) => (e.pointsDelta > 0 ? e.pointsDelta : 0);

function percentChange(current: number, previous: number): Comparison["delta"] {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 100);
}

function signed(n: number, suffix = "") {
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}${suffix}`;
}

export function computeDashboardMetrics(
  events: LoyaltyEvent[],
  campaigns: Campaign[],
  totals: { customerCount: number; pointsIssued: number; rewardsRedeemed: number },
  now: number,
): DashboardMetrics {
  const today = startOfDay(now);
  const weekStart = today - 6 * DAY_MS; // last 7 days including today
  const prevWeekStart = weekStart - 7 * DAY_MS;
  const t = (e: LoyaltyEvent) => Date.parse(e.createdAt);
  const inThisWeek = (e: LoyaltyEvent) => t(e) >= weekStart;
  const inPrevWeek = (e: LoyaltyEvent) => t(e) >= prevWeekStart && t(e) < weekStart;

  // Seven-day series.
  const week: DayActivity[] = Array.from({ length: 7 }, (_, i) => ({
    date: weekStart + i * DAY_MS,
    earned: 0,
    redeemed: 0,
    visits: 0,
    redemptions: 0,
  }));
  for (const e of events) {
    if (!inThisWeek(e)) continue;
    const day = week[Math.round((startOfDay(t(e)) - weekStart) / DAY_MS)];
    if (!day) continue;
    if (e.pointsDelta > 0) day.earned += e.pointsDelta;
    if (isVisit(e)) day.visits += 1;
    if (isRedemption(e)) {
      day.redeemed += -e.pointsDelta;
      day.redemptions += 1;
    }
  }

  // Points issued, week over week.
  const issuedThis = events.filter(inThisWeek).reduce((s, e) => s + issued(e), 0);
  const issuedPrev = events.filter(inPrevWeek).reduce((s, e) => s + issued(e), 0);
  const pct = percentChange(issuedThis, issuedPrev);

  // Rewards redeemed, week over week.
  const redThis = events.filter((e) => inThisWeek(e) && isRedemption(e)).length;
  const redPrev = events.filter((e) => inPrevWeek(e) && isRedemption(e)).length;

  // Customers: first-seen dates and visit counts.
  const firstSeen = new Map<string, number>();
  const visits = new Map<string, number[]>();
  for (const e of events) {
    firstSeen.set(e.customerId, Math.min(firstSeen.get(e.customerId) ?? Infinity, t(e)));
    if (isVisit(e)) visits.set(e.customerId, [...(visits.get(e.customerId) ?? []), t(e)]);
  }
  const newThisWeek = [...firstSeen.values()].filter((ts) => ts >= weekStart).length;

  // Returning = 2+ visits. "New this week" = their second visit happened this week.
  let returning = 0;
  let becameReturning = 0;
  for (const times of visits.values()) {
    if (times.length < 2) continue;
    returning += 1;
    const second = [...times].sort((a, b) => a - b)[1];
    if (second >= weekStart) becameReturning += 1;
  }
  const customerTotal = Math.max(totals.customerCount, firstSeen.size);

  // Per campaign.
  const perCampaign: DashboardMetrics["perCampaign"] = {};
  for (const c of campaigns) perCampaign[c.id] = { pointsIssued: 0, redemptions: 0, members: c.memberCount };
  for (const e of events) {
    const bucket = perCampaign[e.campaignId];
    if (!bucket) continue;
    bucket.pointsIssued += issued(e);
    if (isRedemption(e)) bucket.redemptions += 1;
  }

  return {
    totalCustomers: customerTotal,
    newCustomersThisWeek: newThisWeek,
    pointsIssued: totals.pointsIssued,
    pointsIssuedChange: {
      delta: pct,
      label: pct === null ? null : signed(pct, "%"),
      caption: pct === null ? "No activity the week before" : "vs previous 7 days",
    },
    rewardsRedeemed: totals.rewardsRedeemed,
    rewardsRedeemedChange: {
      delta: redThis - redPrev,
      label: signed(redThis - redPrev),
      caption: `${redThis} in the last 7 days`,
    },
    returningCustomers: returning,
    returningRate: customerTotal ? Math.round((returning / customerTotal) * 100) : null,
    returningChange: {
      delta: becameReturning,
      label: signed(becameReturning),
      caption: "made a 2nd visit this week",
    },
    week,
    perCampaign,
  };
}
