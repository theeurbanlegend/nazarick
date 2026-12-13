import type { CampaignRecord, CustomerRecord, LoyaltySnapshot } from "./loyalty-model";
import type { ChainTx, LoyaltyEvent } from "./types";

/**
 * Deterministic demo history for Aura Cuts Barbershop (mock mode only).
 *
 * Timestamps are generated relative to `now` on every call, so the demo always
 * looks current. Chain statuses follow event age, but `txHash` and
 * `explorerUrl` are always null: no transaction hash is ever invented.
 *
 * Chain statuses follow the production batch window: an event waits up to
 * 24 h for its batch (see SEED_SUBMIT_AFTER_MS), then confirms minutes later.
 *
 * Three campaigns:
 * - The Loyalty Club (active): every customer is a member. The five scripted
 *   customers only take part in this one, so their balances are exact.
 * - Back-to-School Fade (completed): ran 4–5 weeks ago.
 * - Weekday Beard Trim (paused): points per KSh spent.
 */

export const DEMO_BUSINESS_ID = "biz_demo_aura";
export const DEMO_USER_ID = "usr_demo_aura";
export const DEMO_CAMPAIGN_ID = "cmp_demo_loyalty_club";
const SCHOOL_CAMPAIGN_ID = "cmp_demo_school_fade";
const BEARD_CAMPAIGN_ID = "cmp_demo_beard_trim";

const POINTS_PER_VISIT = 10;
const REWARD_THRESHOLD = 100;
const HISTORY_DAYS = 28;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** Customers with a scripted history for the live demo. */
const SCRIPTED: ReadonlyArray<{
  name: string;
  phone: string;
  email?: string;
  visitsAgo: number[]; // days ago, one entry per visit
  adjustment?: { daysAgo: number; points: number; reference: string };
  lastVisitMinutesAgo?: number;
}> = [
  // 7 visits + a 5-point adjustment = 75 (10 pts/visit can't reach 75 alone).
  {
    name: "Brian Mwangi",
    phone: "+254722418305",
    visitsAgo: [26, 22, 18, 14, 10, 6, 3],
    adjustment: { daysAgo: 25, points: 5, reference: "Opening-week welcome bonus" },
  },
  // 4 visits = 40; last visit this morning, still queued for Cardano.
  { name: "Kevin Otieno", phone: "+254711902467", visitsAgo: [20, 13, 6], lastVisitMinutesAgo: 95 },
  // 10 visits = 100, all confirmed on Cardano: a free haircut is ready to redeem.
  {
    name: "David Kamau",
    phone: "+254733561208",
    email: "david.kamau@gmail.com",
    visitsAgo: [27, 24, 21, 18, 15, 12, 9, 7, 5, 3],
  },
  // 6 visits + a 5-point referral bonus = 65.
  {
    name: "Joy Wairimu",
    phone: "+254798224610",
    email: "joy.wairimu@gmail.com",
    visitsAgo: [24, 19, 15, 11, 7, 2],
    adjustment: { daysAgo: 16, points: 5, reference: "Referral bonus" },
  },
  // 3 visits = 30.
  { name: "Sharon Atieno", phone: "+254745318772", visitsAgo: [17, 9, 4] },
];

const OTHER_CUSTOMERS = [
  "Faith Wanjiku", "Samuel Kiprono", "Grace Achieng", "Peter Njoroge", "Mercy Chebet",
  "John Ouma", "Ann Mutua", "Dennis Kiplagat", "Esther Nyambura", "Collins Odhiambo",
  "Victor Mutiso", "Ian Gitau", "Lydia Moraa", "Allan Kibet", "Cynthia Akinyi",
  "Moses Karanja", "Diana Nduta", "Felix Omondi", "Ruth Jepkosgei", "Patrick Mbugua",
  "Linda Awuor",
];

/** Positions in OTHER_CUSTOMERS who also joined the smaller campaigns. */
const SCHOOL_MEMBERS = [0, 2, 5, 8, 12, 16];
const BEARD_MEMBERS = [1, 3, 6, 9, 14];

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

/** Seeded events wait for a batch sent within the 24 h maximum batch age. */
const SEED_SUBMIT_AFTER_MS = 20 * HOUR_MS;
const SEED_CONFIRM_AFTER_MS = SEED_SUBMIT_AFTER_MS + 6 * 60_000;

/** When a seeded event's batch confirms (ms epoch). */
export function seedExpectedConfirmAt(createdAt: number): number {
  return createdAt + SEED_CONFIRM_AFTER_MS;
}

function chainFor(createdAt: number, now: number): ChainTx {
  const age = now - createdAt;
  const base = { network: "preprod" as const, txHash: null, explorerUrl: null, errorCode: null };
  if (age < SEED_SUBMIT_AFTER_MS) {
    return { ...base, status: "NOT_SUBMITTED", submittedAt: null, confirmedAt: null };
  }
  const submittedAt = new Date(createdAt + SEED_SUBMIT_AFTER_MS).toISOString();
  if (age < SEED_CONFIRM_AFTER_MS) return { ...base, status: "PENDING", submittedAt, confirmedAt: null };
  return { ...base, status: "CONFIRMED", submittedAt, confirmedAt: new Date(seedExpectedConfirmAt(createdAt)).toISOString() };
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

/** `count` distinct days between `from` and `to` days ago (inclusive), oldest first. */
function pickDaysBetween(rand: () => number, count: number, from: number, to: number): number[] {
  const days = new Set<number>();
  let guard = 0;
  while (days.size < count && guard++ < 200) days.add(from + Math.floor(rand() * (to - from + 1)));
  return [...days].sort((a, b) => b - a);
}

/** Kenyan mobile number derived from the customer's position (stable across reloads). */
function phoneFor(index: number): string {
  const prefixes = ["0722", "0712", "0701", "0790", "0757", "0115", "0728", "0740"];
  const prefix = prefixes[index % prefixes.length];
  const rest = String((index * 7919 + 104_729) % 1_000_000).padStart(6, "0");
  return `+254${prefix.slice(1)}${rest}`;
}

/** Customer code shown on the loyalty card, e.g. JP-BM7Q (stable across reloads). */
export function customerCodeFor(name: string, index: number): string {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase()
    .slice(0, 2)
    .padEnd(2, "X");
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const n = (index * 7349 + 1931) % (alphabet.length * alphabet.length);
  return `JP-${initials}${alphabet[Math.floor(n / alphabet.length)]}${alphabet[n % alphabet.length]}`;
}

function emailFor(name: string): string {
  return `${name.toLowerCase().replace(/\s+/g, ".")}@gmail.com`;
}

function demoCampaigns(now: number): CampaignRecord[] {
  const iso = (daysAgo: number) => new Date(now - daysAgo * DAY_MS).toISOString();
  const base = { businessId: DEMO_BUSINESS_ID, category: "BARBERSHOP" as const };
  return [
    {
      ...base,
      id: DEMO_CAMPAIGN_ID,
      name: "The Loyalty Club",
      description:
        "Earn 10 points every time you get a cut at Aura Cuts. Collect 100 points and your next haircut is on us.",
      terms: "One qualifying visit per day. Rewards can't be exchanged for cash.",
      rules: { pointsPerVisit: POINTS_PER_VISIT, kesPerPoint: null, minPurchaseKes: null, welcomeBonus: null },
      reward: {
        name: "Free haircut",
        description: "Any standard cut of your choice, including a line-up.",
        imageDataUrl: null,
      },
      rewardThreshold: REWARD_THRESHOLD,
      lifecycle: "ACTIVE",
      joinCode: "AURA-LC7",
      joinUrl: "/join/AURA-LC7",
      createdAt: iso(30),
      updatedAt: iso(30),
    },
    {
      ...base,
      id: BEARD_CAMPAIGN_ID,
      name: "Weekday Beard Trim",
      description: "Quieter weekdays, sharper beards. Earn a point for every KSh 50 you spend on weekdays.",
      terms: "Monday to Friday only. Minimum spend KSh 300.",
      rules: { pointsPerVisit: null, kesPerPoint: 50, minPurchaseKes: 300, welcomeBonus: null },
      reward: {
        name: "Free beard trim",
        description: "A full beard shape-up with hot towel.",
        imageDataUrl: null,
      },
      rewardThreshold: 30,
      lifecycle: "PAUSED",
      joinCode: "AURA-BT4",
      joinUrl: "/join/AURA-BT4",
      createdAt: iso(26),
      updatedAt: iso(9),
    },
    {
      ...base,
      id: SCHOOL_CAMPAIGN_ID,
      name: "Back-to-School Fade",
      description: "A short campaign for the school term: 20 points per kids' cut, a free cut at 60 points.",
      terms: "For children under 16. Ended when schools reopened.",
      rules: { pointsPerVisit: 20, kesPerPoint: null, minPurchaseKes: null, welcomeBonus: null },
      reward: {
        name: "Free kids' cut",
        description: "One kids' haircut, any style.",
        imageDataUrl: null,
      },
      rewardThreshold: 60,
      lifecycle: "COMPLETED",
      joinCode: "AURA-BS2",
      joinUrl: "/join/AURA-BS2",
      createdAt: iso(40),
      updatedAt: iso(28),
    },
  ];
}

/** The full demo dataset: campaigns, customers and events (newest first). */
export function buildDemoSnapshot(nowInput: number): LoyaltySnapshot {
  // Round to the minute so repeated calls within a minute agree exactly.
  const now = Math.floor(nowInput / 60_000) * 60_000;
  const rand = mulberry32(20261211);
  const events: LoyaltyEvent[] = [];
  const customers: CustomerRecord[] = [];
  let seq = 0;

  const push = (
    campaignId: string,
    customerIndex: number,
    name: string,
    type: LoyaltyEvent["type"],
    pointsDelta: number,
    at: number,
    purchaseReference: string | null = null,
  ) => {
    seq += 1;
    const campaignKey = campaignId.replace("cmp_demo_", "");
    events.push({
      id: `evt_demo_${String(seq).padStart(4, "0")}`,
      type,
      membershipId:
        campaignId === DEMO_CAMPAIGN_ID ? `mem_demo_${customerIndex}` : `mem_demo_${campaignKey}_${customerIndex}`,
      campaignId,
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
    customers.push({
      id: `cus_demo_${i}`,
      businessId: DEMO_BUSINESS_ID,
      name: c.name,
      phone: c.phone,
      email: c.email ?? null,
      customerCode: customerCodeFor(c.name, i),
    });
    c.visitsAgo.forEach((d) =>
      push(DEMO_CAMPAIGN_ID, i, c.name, "EARN", POINTS_PER_VISIT, atOpeningHours(now, d, rand)),
    );
    if (c.lastVisitMinutesAgo) {
      push(DEMO_CAMPAIGN_ID, i, c.name, "EARN", POINTS_PER_VISIT, now - c.lastVisitMinutesAgo * 60_000);
    }
    if (c.adjustment) {
      push(
        DEMO_CAMPAIGN_ID,
        i,
        c.name,
        "ADJUSTMENT",
        c.adjustment.points,
        atOpeningHours(now, c.adjustment.daysAgo, rand),
        c.adjustment.reference,
      );
    }
  });

  OTHER_CUSTOMERS.forEach((name, j) => {
    const index = SCRIPTED.length + j;
    customers.push({
      id: `cus_demo_${index}`,
      businessId: DEMO_BUSINESS_ID,
      name,
      phone: phoneFor(index),
      email: j % 5 === 1 || j % 5 === 3 ? emailFor(name) : null,
      customerCode: customerCodeFor(name, index),
    });
    // ~20% regulars (often reach a reward), ~30% occasional, ~50% mostly one-off visitors.
    const r = rand();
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
      push(DEMO_CAMPAIGN_ID, index, name, "EARN", POINTS_PER_VISIT, at);
      balance += POINTS_PER_VISIT;
      if (balance >= REWARD_THRESHOLD) {
        push(DEMO_CAMPAIGN_ID, index, name, "REDEEM", -REWARD_THRESHOLD, at + 4 * 60_000);
        balance -= REWARD_THRESHOLD;
      }
    }
  });

  // Back-to-School Fade: 20 pts per kids' cut, free cut at 60. Ran 29–34 days ago.
  for (const j of SCHOOL_MEMBERS) {
    const index = SCRIPTED.length + j;
    const name = OTHER_CUSTOMERS[j];
    let balance = 0;
    for (const d of pickDaysBetween(rand, 1 + Math.floor(rand() * 3), 29, 34)) {
      const at = atOpeningHours(now, d, rand);
      push(SCHOOL_CAMPAIGN_ID, index, name, "EARN", 20, at);
      balance += 20;
      if (balance >= 60) {
        push(SCHOOL_CAMPAIGN_ID, index, name, "REDEEM", -60, at + 3 * 60_000);
        balance -= 60;
      }
    }
  }

  // Weekday Beard Trim: 1 pt per KSh 50, min KSh 300, reward at 30. Paused 9 days ago.
  for (const j of BEARD_MEMBERS) {
    const index = SCRIPTED.length + j;
    const name = OTHER_CUSTOMERS[j];
    let balance = 0;
    for (const day of pickDaysBetween(rand, 1 + Math.floor(rand() * 3), 10, 24)) {
      // Weekdays only: move a weekend visit back to the Friday before.
      let d = day;
      while ([0, 6].includes(new Date(now - d * DAY_MS).getDay())) d += 1;
      const at = atOpeningHours(now, d, rand);
      const spend = 300 + Math.floor(rand() * 11) * 50; // KSh 300–800
      const points = Math.floor(spend / 50);
      push(BEARD_CAMPAIGN_ID, index, name, "EARN", points, at, `KSh ${spend} purchase`);
      balance += points;
      if (balance >= 30) {
        push(BEARD_CAMPAIGN_ID, index, name, "REDEEM", -30, at + 3 * 60_000);
        balance -= 30;
      }
    }
  }

  // One visit whose Cardano record failed (provider outage). Per the contract
  // its points are never credited, so it counts in no balance or total.
  {
    const j = OTHER_CUSTOMERS.length - 1;
    const index = SCRIPTED.length + j;
    const at = atOpeningHours(now, 1, rand);
    push(DEMO_CAMPAIGN_ID, index, OTHER_CUSTOMERS[j], "EARN", POINTS_PER_VISIT, at);
    const failed = events.at(-1)!;
    failed.chainTx = {
      status: "FAILED",
      network: "preprod",
      txHash: null,
      explorerUrl: null,
      submittedAt: new Date(at + 4 * HOUR_MS).toISOString(),
      confirmedAt: null,
      errorCode: "PROVIDER_UNAVAILABLE",
    };
  }

  // Customers for the Cardano scenarios (appended, so earlier ids and codes don't move).
  {
    // Sharon Atieno: a visit whose batch confirmed moments ago. The ledger has it
    // as CONFIRMED, but the chain read hasn't caught up yet ("Updating").
    const sharon = SCRIPTED.findIndex((c) => c.name === "Sharon Atieno");
    push(DEMO_CAMPAIGN_ID, sharon, SCRIPTED[sharon].name, "EARN", POINTS_PER_VISIT, now - 25 * 60_000);
    const recent = events.at(-1)!;
    recent.chainTx = {
      ...recent.chainTx,
      status: "CONFIRMED",
      submittedAt: new Date(now - 4 * 60_000).toISOString(),
      confirmedAt: new Date(now - 30_000).toISOString(),
    };

    // Wanjiru Kariuki: 90 confirmed points plus a visit this morning still queued
    // for tonight's batch. Redeeming returns POINTS_CONFIRMING with a wait of hours.
    let index = SCRIPTED.length + OTHER_CUSTOMERS.length;
    const wanjiru = "Wanjiru Kariuki";
    customers.push({
      id: `cus_demo_${index}`,
      businessId: DEMO_BUSINESS_ID,
      name: wanjiru,
      phone: phoneFor(index),
      email: null,
      customerCode: customerCodeFor(wanjiru, index),
    });
    for (const d of [27, 24, 21, 17, 14, 11, 8, 5, 3]) {
      push(DEMO_CAMPAIGN_ID, index, wanjiru, "EARN", POINTS_PER_VISIT, now - d * DAY_MS - 2 * HOUR_MS);
    }
    push(DEMO_CAMPAIGN_ID, index, wanjiru, "EARN", POINTS_PER_VISIT, now - 2 * HOUR_MS);

    // Amina Hassan: joined today; her first visit is waiting for its batch, so
    // she has no points on Cardano yet (holding 404).
    index += 1;
    const amina = "Amina Hassan";
    customers.push({
      id: `cus_demo_${index}`,
      businessId: DEMO_BUSINESS_ID,
      name: amina,
      phone: phoneFor(index),
      email: emailFor(amina),
      customerCode: customerCodeFor(amina, index),
    });
    push(DEMO_CAMPAIGN_ID, index, amina, "EARN", POINTS_PER_VISIT, now - 40 * 60_000);
  }

  // A reward is redeemed only once the points it spends have confirmed (ledger
  // decision b), so every earn before a redemption in the same membership is
  // already confirmed in this history.
  const lastRedeemAt = new Map<string, number>();
  for (const e of events) {
    if (e.type !== "REDEEM") continue;
    const at = Date.parse(e.createdAt);
    if (at > (lastRedeemAt.get(e.membershipId) ?? 0)) lastRedeemAt.set(e.membershipId, at);
  }
  for (const e of events) {
    const redeemAt = lastRedeemAt.get(e.membershipId);
    if (e.pointsDelta <= 0 || redeemAt === undefined || e.chainTx.status === "CONFIRMED") continue;
    const at = Date.parse(e.createdAt);
    if (at > redeemAt) continue;
    e.chainTx = {
      ...e.chainTx,
      status: "CONFIRMED",
      submittedAt: new Date(at + 60_000).toISOString(),
      confirmedAt: new Date(Math.max(at + 2 * 60_000, redeemAt - 30_000)).toISOString(),
    };
  }

  return {
    campaigns: demoCampaigns(now),
    customers,
    events: events.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    memberships: [],
  };
}
