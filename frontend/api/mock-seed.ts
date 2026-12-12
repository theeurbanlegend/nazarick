import type { Campaign, ChainTx, LoyaltyEvent } from "./types";

/**
 * Deterministic demo history for Aura Cuts Barbershop (mock mode only).
 *
 * Timestamps are generated relative to `now` on every call, so the demo always
 * looks current. Chain statuses follow event age, but `txHash` and
 * `explorerUrl` are always null: no transaction hash is ever invented.
 */

export const DEMO_BUSINESS_ID = "biz_demo_aura";
export const DEMO_USER_ID = "usr_demo_aura";
export const DEMO_CAMPAIGN_ID = "cmp_demo_loyalty_club";

const POINTS_PER_VISIT = 10;
const REWARD_THRESHOLD = 100;
const HISTORY_DAYS = 28;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** Customers with a scripted history for the live demo. */
const SCRIPTED: ReadonlyArray<{
  name: string;
  visitsAgo: number[]; // days ago, one entry per visit
  adjustment?: { daysAgo: number; points: number };
  lastVisitMinutesAgo?: number;
}> = [
  // 7 visits + a 5-point adjustment = 75 (10 pts/visit can't reach 75 alone).
  { name: "Brian Mwangi", visitsAgo: [26, 22, 18, 14, 10, 6, 3], adjustment: { daysAgo: 25, points: 5 } },
  // 4 visits = 40; last visit this morning, still queued for Cardano.
  { name: "Kevin Otieno", visitsAgo: [20, 13, 6], lastVisitMinutesAgo: 95 },
  // 10 visits = 100: a free haircut is waiting.
  { name: "David Kamau", visitsAgo: [27, 24, 21, 18, 15, 12, 9, 6, 4, 1] },
];

const OTHER_CUSTOMERS = [
  "Faith Wanjiku", "Samuel Kiprono", "Grace Achieng", "Peter Njoroge", "Mercy Chebet",
  "John Ouma", "Ann Mutua", "Dennis Kiplagat", "Esther Nyambura", "Collins Odhiambo",
  "Joy Wairimu", "Victor Mutiso", "Sharon Atieno", "Ian Gitau", "Lydia Moraa",
  "Allan Kibet", "Cynthia Akinyi", "Moses Karanja", "Diana Nduta", "Felix Omondi",
  "Ruth Jepkosgei", "Patrick Mbugua", "Linda Awuor",
];

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A time during opening hours (08:00–19:30) on the day `daysAgo` days before `now`. */
function atOpeningHours(now: number, daysAgo: number, rand: () => number): number {
  const day = new Date(now - daysAgo * DAY_MS);
  day.setHours(8, 0, 0, 0);
  const t = day.getTime() + Math.floor(rand() * 11.5 * HOUR_MS);
  // Today's slot may still be in the future: move it to earlier today, else yesterday.
  if (t > now - 20 * 60_000) {
    return daysAgo === 0 ? now - (30 + Math.floor(rand() * 90)) * 60_000 : t - DAY_MS;
  }
  return t;
}

function chainFor(createdAt: number, now: number): ChainTx {
  const age = now - createdAt;
  const base = { network: "preprod" as const, txHash: null, explorerUrl: null, errorCode: null };
  if (age > 2 * DAY_MS) {
    return {
      ...base,
      status: "CONFIRMED",
      submittedAt: new Date(createdAt + 2 * HOUR_MS).toISOString(),
      confirmedAt: new Date(createdAt + 2 * HOUR_MS + 6 * 60_000).toISOString(),
    };
  }
  if (age > 6 * HOUR_MS) {
    return {
      ...base,
      status: "PENDING",
      submittedAt: new Date(createdAt + 4 * HOUR_MS).toISOString(),
      confirmedAt: null,
    };
  }
  return { ...base, status: "NOT_SUBMITTED", submittedAt: null, confirmedAt: null };
}

/** Recent days are busier (the programme is growing) and weekends busiest. */
function pickVisitDays(rand: () => number, count: number, now: number): number[] {
  const weights: number[] = [];
  for (let d = 0; d < HISTORY_DAYS; d++) {
    const weekday = new Date(now - d * DAY_MS).getDay();
    const weekend = weekday === 0 || weekday === 6 ? 1.7 : weekday === 5 ? 1.3 : 1;
    const growth = 1 + 0.9 * (1 - d / HISTORY_DAYS);
    weights.push(weekend * growth);
  }
  const total = weights.reduce((a, b) => a + b, 0);
  const days = new Set<number>();
  let guard = 0;
  while (days.size < count && guard++ < 500) {
    let r = rand() * total;
    let d = 0;
    while (r > weights[d] && d < HISTORY_DAYS - 1) r -= weights[d++];
    days.add(d);
  }
  return [...days].sort((a, b) => b - a);
}

export function buildDemoCampaign(now: number, memberCount: number): Campaign {
  const created = new Date(now - 30 * DAY_MS).toISOString();
  return {
    id: DEMO_CAMPAIGN_ID,
    businessId: DEMO_BUSINESS_ID,
    name: "The Loyalty Club",
    earningRule: { type: "PER_VISIT", value: POINTS_PER_VISIT },
    rewardThreshold: REWARD_THRESHOLD,
    rewardDescription: "One free haircut",
    terms: "One qualifying visit per day. Rewards can't be exchanged for cash.",
    status: "ACTIVE",
    joinCode: "AURA-LC7",
    joinUrl: "/join/AURA-LC7",
    memberCount,
    createdAt: created,
    updatedAt: created,
  };
}

/** All demo events, newest first. */
export function buildDemoEvents(nowInput: number): LoyaltyEvent[] {
  // Round to the minute so repeated calls within a minute agree exactly.
  const now = Math.floor(nowInput / 60_000) * 60_000;
  const rand = mulberry32(20261211);
  const events: LoyaltyEvent[] = [];
  let seq = 0;

  const push = (
    customerIndex: number,
    name: string,
    type: LoyaltyEvent["type"],
    pointsDelta: number,
    at: number,
    purchaseReference: string | null = null,
  ) => {
    seq += 1;
    events.push({
      id: `evt_demo_${String(seq).padStart(4, "0")}`,
      type,
      membershipId: `mem_demo_${customerIndex}`,
      campaignId: DEMO_CAMPAIGN_ID,
      businessId: DEMO_BUSINESS_ID,
      customerId: `cus_demo_${customerIndex}`,
      customerDisplayName: name,
      pointsDelta,
      purchaseReference,
      actorUserId: DEMO_USER_ID,
      createdAt: new Date(at).toISOString(),
      chainTx: chainFor(at, now),
    });
  };

  SCRIPTED.forEach((c, i) => {
    c.visitsAgo.forEach((d) => push(i, c.name, "EARN", POINTS_PER_VISIT, atOpeningHours(now, d, rand)));
    if (c.lastVisitMinutesAgo) {
      push(i, c.name, "EARN", POINTS_PER_VISIT, now - c.lastVisitMinutesAgo * 60_000);
    }
    if (c.adjustment) {
      push(
        i,
        c.name,
        "ADJUSTMENT",
        c.adjustment.points,
        atOpeningHours(now, c.adjustment.daysAgo, rand),
        "Opening-week welcome bonus",
      );
    }
  });

  OTHER_CUSTOMERS.forEach((name, j) => {
    const index = SCRIPTED.length + j;
    // A few regulars, many occasional visitors.
    const r = rand();
    // ~20% regulars (often reach a reward), ~30% occasional, ~50% mostly one-off visitors.
    const visits =
      r < 0.2
        ? 10 + Math.floor(rand() * 4)
        : r < 0.5
          ? 3 + Math.floor(rand() * 5)
          : rand() < 0.8
            ? 1
            : 2;
    let balance = 0;
    for (const d of pickVisitDays(rand, visits, now)) {
      const at = atOpeningHours(now, d, rand);
      push(index, name, "EARN", POINTS_PER_VISIT, at);
      balance += POINTS_PER_VISIT;
      if (balance >= REWARD_THRESHOLD) {
        push(index, name, "REDEEM", -REWARD_THRESHOLD, at + 4 * 60_000);
        balance -= REWARD_THRESHOLD;
      }
    }
  });

  return events.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const DEMO_MEMBER_COUNT = SCRIPTED.length + OTHER_CUSTOMERS.length;
