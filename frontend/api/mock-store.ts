import { STORAGE_KEYS } from "@/lib/constants";
import { balanceOf } from "./ledger";
import type {
  CampaignPatch,
  CampaignRecord,
  CustomerRecord,
  LoyaltySnapshot,
  MembershipRecord,
  NewCampaignInput,
} from "./loyalty-model";
import { buildDemoSnapshot, DEMO_BUSINESS_ID } from "./mock-seed";
import type { Campaign, ChainTx, LoyaltyEvent } from "./types";

/**
 * The single source of loyalty data in mock mode. The mock `Api` (Overview)
 * and every merchant and customer screen read from here, so all pages show
 * the same figures.
 *
 * The demo seed is rebuilt relative to "now" on each read; only what changes
 * in the app (new campaigns, edits, pause/resume, earns, redemptions and
 * customers who join) is saved in localStorage.
 *
 * Cardano: nothing here touches a blockchain. Chain statuses of events made
 * in the app are simulated from their age, and `txHash` / `explorerUrl` stay
 * null, so the UI never shows a transaction that doesn't exist.
 */

interface StoredChanges {
  version: 2;
  created: CampaignRecord[];
  patches: Record<string, CampaignPatch & { updatedAt: string }>;
  /** Earns and redemptions recorded in the app. `chainTx` is recomputed on read. */
  events: LoyaltyEvent[];
  /** Customers who joined through /join. */
  customers: CustomerRecord[];
  memberships: MembershipRecord[];
  /** membershipId → time a redemption asked for its queued earns to be sent on-chain now. */
  flushes: Record<string, number>;
}

const EMPTY: StoredChanges = { version: 2, created: [], patches: {}, events: [], customers: [], memberships: [], flushes: {} };

function readChanges(): StoredChanges {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.mockLoyalty);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<StoredChanges> & { version?: number };
    if (!Array.isArray(parsed.created) || typeof parsed.patches !== "object" || parsed.patches === null) {
      return EMPTY;
    }
    // Version 1 only stored campaign changes.
    return {
      version: 2,
      created: parsed.created,
      patches: parsed.patches,
      events: Array.isArray(parsed.events) ? parsed.events : [],
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      memberships: Array.isArray(parsed.memberships) ? parsed.memberships : [],
      flushes: parsed.flushes && typeof parsed.flushes === "object" ? parsed.flushes : {},
    };
  } catch {
    return EMPTY;
  }
}

function writeChanges(changes: StoredChanges) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEYS.mockLoyalty, JSON.stringify(changes));
}

function applyPatch(record: CampaignRecord, changes: StoredChanges): CampaignRecord {
  const patch = changes.patches[record.id];
  return patch ? { ...record, ...patch } : record;
}

// ---------------------------------------------------------------------------
// Simulated chain lifecycle (mock mode only)

/** Earns wait for the next batch, then confirm. */
const EARN_QUEUED_MS = 20_000;
const EARN_CONFIRMED_MS = 60_000;
/** Redemptions are sent straight away. */
const REDEEM_CONFIRMED_MS = 30_000;
/** After a redemption flushes a membership's queued earns. */
export const FLUSH_CONFIRM_MS = 15_000;

function chainAt(
  status: ChainTx["status"],
  submittedAt: number | null,
  confirmedAt: number | null,
): ChainTx {
  return {
    status,
    network: "preprod",
    txHash: null,
    explorerUrl: null,
    submittedAt: submittedAt === null ? null : new Date(submittedAt).toISOString(),
    confirmedAt: confirmedAt === null ? null : new Date(confirmedAt).toISOString(),
    errorCode: null,
  };
}

function simulatedChain(e: LoyaltyEvent, now: number): ChainTx {
  const at = Date.parse(e.createdAt);
  if (e.type === "REDEEM") {
    return now - at < REDEEM_CONFIRMED_MS
      ? chainAt("PENDING", at, null)
      : chainAt("CONFIRMED", at, at + REDEEM_CONFIRMED_MS);
  }
  if (now - at < EARN_QUEUED_MS) return chainAt("NOT_SUBMITTED", null, null);
  if (now - at < EARN_CONFIRMED_MS) return chainAt("PENDING", at + EARN_QUEUED_MS, null);
  return chainAt("CONFIRMED", at + EARN_QUEUED_MS, at + EARN_CONFIRMED_MS);
}

/** A flushed membership's queued earns are sent at once and confirm shortly after. */
function applyFlush(e: LoyaltyEvent, flushes: Record<string, number>, now: number): LoyaltyEvent {
  const flushAt = flushes[e.membershipId];
  if (flushAt === undefined || e.pointsDelta <= 0) return e;
  if (e.chainTx.status === "CONFIRMED" || e.chainTx.status === "FAILED") return e;
  if (Date.parse(e.createdAt) > flushAt) return e;
  const chainTx =
    now - flushAt < FLUSH_CONFIRM_MS
      ? chainAt("PENDING", flushAt, null)
      : chainAt("CONFIRMED", flushAt, flushAt + FLUSH_CONFIRM_MS);
  return { ...e, chainTx };
}

// ---------------------------------------------------------------------------
// Reads

/** Everything one merchant's screens need. Newly registered merchants start empty. */
export function loyaltySnapshot(businessId: string, now: number): LoyaltySnapshot {
  const changes = readChanges();
  const seed: LoyaltySnapshot =
    businessId === DEMO_BUSINESS_ID ? buildDemoSnapshot(now) : { campaigns: [], customers: [], events: [], memberships: [] };
  const created = changes.created.filter((c) => c.businessId === businessId);
  const campaigns = [...seed.campaigns, ...created]
    .map((c) => applyPatch(c, changes))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const stored = changes.events
    .filter((e) => e.businessId === businessId)
    .map((e) => ({ ...e, chainTx: simulatedChain(e, now) }));
  const events = [...seed.events, ...stored]
    .map((e) => applyFlush(e, changes.flushes, now))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const customers = [...seed.customers, ...changes.customers.filter((c) => c.businessId === businessId)];
  const memberships = changes.memberships.filter((m) => m.businessId === businessId);
  return { campaigns, customers, events, memberships };
}

/** Distinct members of each campaign: customers with activity, plus joins with none yet. */
export function memberCounts(events: LoyaltyEvent[], joins: MembershipRecord[] = []): Map<string, number> {
  const members = new Map<string, Set<string>>();
  for (const e of [...events, ...joins]) {
    if (!members.has(e.campaignId)) members.set(e.campaignId, new Set());
    members.get(e.campaignId)!.add(e.customerId);
  }
  return new Map([...members].map(([id, set]) => [id, set.size]));
}

/**
 * Finds a campaign by id or join code for the public customer pages, which
 * have no merchant session. Returns its business's snapshot too.
 */
export function findCampaignPublic(
  idOrCode: string,
  now: number,
): { campaign: CampaignRecord; snapshot: LoyaltySnapshot } | null {
  const key = idOrCode.trim().toUpperCase();
  const matches = (c: CampaignRecord) => c.id.toUpperCase() === key || c.joinCode === key;
  const businessIds = new Set([DEMO_BUSINESS_ID, ...readChanges().created.map((c) => c.businessId)]);
  for (const businessId of businessIds) {
    const snapshot = loyaltySnapshot(businessId, now);
    const campaign = snapshot.campaigns.find(matches);
    if (campaign) return { campaign, snapshot };
  }
  return null;
}

/** Membership id for a customer in a campaign (the seed's ids are kept). */
export function membershipIdFor(snapshot: LoyaltySnapshot, campaignId: string, customerId: string): string {
  const fromEvent = snapshot.events.find((e) => e.campaignId === campaignId && e.customerId === customerId);
  if (fromEvent) return fromEvent.membershipId;
  const joined = snapshot.memberships.find((m) => m.campaignId === campaignId && m.customerId === customerId);
  if (joined) return joined.id;
  return `mem_${campaignId.replace(/^cmp_/, "")}_${customerId.replace(/^cus_/, "")}`;
}

/** Parses a membership id produced by `membershipIdFor` or found in the events. */
export function resolveMembership(
  snapshot: LoyaltySnapshot,
  membershipId: string,
): { campaign: CampaignRecord; customer: CustomerRecord; events: LoyaltyEvent[] } | null {
  const events = snapshot.events.filter((e) => e.membershipId === membershipId);
  let campaignId = events[0]?.campaignId;
  let customerId = events[0]?.customerId;
  if (!campaignId || !customerId) {
    // A new membership: find the campaign/customer pair whose id it encodes.
    for (const c of snapshot.campaigns) {
      for (const cu of snapshot.customers) {
        if (membershipIdFor(snapshot, c.id, cu.id) === membershipId) {
          campaignId = c.id;
          customerId = cu.id;
        }
      }
    }
  }
  const campaign = snapshot.campaigns.find((c) => c.id === campaignId);
  const customer = snapshot.customers.find((c) => c.id === customerId);
  return campaign && customer ? { campaign, customer, events } : null;
}

// ---------------------------------------------------------------------------
// Writes

export function appendEvent(event: LoyaltyEvent) {
  const changes = readChanges();
  writeChanges({ ...changes, events: [...changes.events, event] });
}

export function insertCustomer(customer: CustomerRecord) {
  const changes = readChanges();
  writeChanges({ ...changes, customers: [...changes.customers, customer] });
}

export function insertMembership(membership: MembershipRecord) {
  const changes = readChanges();
  writeChanges({ ...changes, memberships: [...changes.memberships, membership] });
}

/** A redemption needs these queued points now: send them on-chain (simulated). */
export function flushMembership(membershipId: string, now: number) {
  const changes = readChanges();
  if (changes.flushes[membershipId] !== undefined && now - changes.flushes[membershipId] < FLUSH_CONFIRM_MS) return;
  writeChanges({ ...changes, flushes: { ...changes.flushes, [membershipId]: now } });
}

/** Balance of one membership right now. */
export function membershipBalance(snapshot: LoyaltySnapshot, membershipId: string) {
  return balanceOf(snapshot.events.filter((e) => e.membershipId === membershipId));
}

// ---------------------------------------------------------------------------
// Idempotency (contract: `Idempotency-Key` on earn and redeem)

interface IdempotentEntry {
  fingerprint: string;
  response: unknown;
}

function readIdempotency(): Record<string, IdempotentEntry> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(window.sessionStorage.getItem(STORAGE_KEYS.mockIdempotency) ?? "{}");
  } catch {
    return {};
  }
}

/** The stored response for this key, or undefined. Throws if the key was used with a different body. */
export function idempotentReplay<T>(key: string, fingerprint: string): T | undefined {
  const entry = readIdempotency()[key];
  if (!entry) return undefined;
  if (entry.fingerprint !== fingerprint) throw new Error("IDEMPOTENCY_CONFLICT");
  return entry.response as T;
}

export function rememberIdempotent(key: string, fingerprint: string, response: unknown) {
  if (typeof window === "undefined") return;
  const all = readIdempotency();
  all[key] = { fingerprint, response };
  window.sessionStorage.setItem(STORAGE_KEYS.mockIdempotency, JSON.stringify(all));
}

// ---------------------------------------------------------------------------
// Campaigns

/** Maps a record to the contract's `Campaign`. The API has no "completed" state, so it reads as PAUSED. */
export function toWireCampaign(record: CampaignRecord, memberCount: number): Campaign {
  const { rules } = record;
  return {
    id: record.id,
    businessId: record.businessId,
    name: record.name,
    earningRule:
      rules.pointsPerVisit !== null
        ? { type: "PER_VISIT", value: rules.pointsPerVisit }
        : { type: "PER_AMOUNT", value: rules.kesPerPoint ?? 1 },
    rewardThreshold: record.rewardThreshold,
    rewardDescription: record.reward.name,
    terms: record.terms,
    status: record.lifecycle === "ACTIVE" ? "ACTIVE" : "PAUSED",
    joinCode: record.joinCode,
    joinUrl: record.joinUrl,
    memberCount,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I

function codePrefix(businessName: string): string {
  const letters = businessName.toUpperCase().replace(/[^A-Z]/g, "");
  return (letters.slice(0, 4) || "JIRA").padEnd(4, "X");
}

function randomCode(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

/** A join code like AURA-K4P that no other campaign uses. */
function uniqueJoinCode(businessName: string, taken: Set<string>): string {
  const prefix = codePrefix(businessName);
  for (let attempt = 0; attempt < 200; attempt++) {
    const code = `${prefix}-${randomCode(attempt < 100 ? 3 : 4)}`;
    if (!taken.has(code)) return code;
  }
  return `${prefix}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
}

/** A customer code like JP-7K3Q that no other customer uses. */
export function uniqueCustomerCode(taken: Set<string>): string {
  for (let attempt = 0; attempt < 200; attempt++) {
    const code = `JP-${randomCode(4)}`;
    if (!taken.has(code)) return code;
  }
  return `JP-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
}

export function insertCampaign(
  businessId: string,
  businessName: string,
  input: NewCampaignInput,
  now: number,
): CampaignRecord {
  const changes = readChanges();
  const taken = new Set([
    ...buildDemoSnapshot(now).campaigns.map((c) => c.joinCode),
    ...changes.created.map((c) => c.joinCode),
  ]);
  const joinCode = uniqueJoinCode(businessName, taken);
  const at = new Date(now).toISOString();
  const record: CampaignRecord = {
    ...input,
    id: `cmp_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    businessId,
    lifecycle: "ACTIVE",
    joinCode,
    joinUrl: `/join/${joinCode}`,
    createdAt: at,
    updatedAt: at,
  };
  writeChanges({ ...changes, created: [...changes.created, record] });
  return record;
}

/** Saves a patch; returns the updated record, or null if the campaign doesn't exist. */
export function patchCampaign(
  businessId: string,
  campaignId: string,
  patch: CampaignPatch,
  now: number,
): CampaignRecord | null {
  const current = loyaltySnapshot(businessId, now).campaigns.find((c) => c.id === campaignId);
  if (!current) return null;
  const changes = readChanges();
  const updatedAt = new Date(now).toISOString();
  const isCreated = changes.created.some((c) => c.id === campaignId);
  if (isCreated) {
    changes.created = changes.created.map((c) => (c.id === campaignId ? { ...c, ...patch, updatedAt } : c));
  } else {
    changes.patches = { ...changes.patches, [campaignId]: { ...changes.patches[campaignId], ...patch, updatedAt } };
  }
  writeChanges(changes);
  return { ...current, ...patch, updatedAt };
}
