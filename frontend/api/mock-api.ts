import { issuedPoints, redeemedPoints } from "./ledger";
import { DEMO_ACCOUNT, MOCK_LATENCY_MS, STORAGE_KEYS } from "@/lib/constants";
import type { Api } from "./api";
import { mockLookupCustomer, mockRedeemReward, mockTokenHolding } from "./mock-loyalty";
import { loyaltySnapshot, memberCounts, toWireCampaign } from "./mock-store";
import {
  ApiError,
  type AuthResponse,
  type Business,
  type BusinessProfileInput,
  type Campaign,
  type LoyaltyEvent,
  type MerchantOverview,
  type User,
} from "./types";

/**
 * In-browser stand-in for the backend, implementing the same `Api` interface.
 * Data lives in localStorage so a demo survives reloads. Clearly mock-only:
 * no network calls and no blockchain activity.
 *
 * To see error states, run `sessionStorage.setItem("jp.mock.fail", "1")` in the
 * browser console; data reads then fail with INTERNAL until it's removed.
 */

const FAIL_FLAG = "jp.mock.fail";
const EVENTS_PAGE_DEFAULT = 20;
const EVENTS_PAGE_MAX = 100;
const RECENT_EVENTS_MAX = 10;

interface MockAccount {
  user: User;
  business: Business | null;
  password: string;
}

interface MockDb {
  version: 1;
  accounts: MockAccount[];
}

const MOCK_TOKEN_PREFIX = "mock.";

const DEMO_SEED: MockAccount = {
  password: DEMO_ACCOUNT.password,
  user: {
    id: "usr_demo_aura",
    email: DEMO_ACCOUNT.email,
    role: "MERCHANT_OWNER",
    businessId: "biz_demo_aura",
    createdAt: "2026-09-02T08:30:00.000Z",
  },
  business: {
    id: "biz_demo_aura",
    name: "Aura Cuts Barbershop",
    category: "BARBERSHOP",
    location: "Moi Avenue, Nairobi CBD",
    logoUrl: null,
    contactPhone: "+254712345678",
    contactEmail: DEMO_ACCOUNT.email,
    status: "ACTIVE",
    createdAt: "2026-09-02T08:30:00.000Z",
  },
};

function load(): MockDb {
  const fresh: MockDb = { version: 1, accounts: [DEMO_SEED] };
  if (typeof window === "undefined") return fresh;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.mockDb);
    if (!raw) return fresh;
    const db = JSON.parse(raw) as MockDb;
    if (db.version !== 1 || !Array.isArray(db.accounts)) return fresh;
    if (!db.accounts.some((a) => a.user.id === DEMO_SEED.user.id)) {
      db.accounts.unshift(DEMO_SEED);
    }
    return db;
  } catch {
    return fresh;
  }
}

function save(db: MockDb) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEYS.mockDb, JSON.stringify(db));
}

function delay<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), MOCK_LATENCY_MS));
}

function fail(error: ApiError): Promise<never> {
  return new Promise((_, reject) => setTimeout(() => reject(error), MOCK_LATENCY_MS));
}

function newId(prefix: string) {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function tokenFor(userId: string) {
  return `${MOCK_TOKEN_PREFIX}${userId}`;
}

function accountForToken(db: MockDb, token: string) {
  if (!token.startsWith(MOCK_TOKEN_PREFIX)) return undefined;
  const userId = token.slice(MOCK_TOKEN_PREFIX.length);
  return db.accounts.find((a) => a.user.id === userId);
}

function authResponse(account: MockAccount): AuthResponse {
  return { token: tokenFor(account.user.id), user: account.user, business: account.business };
}

function normaliseProfile(input: BusinessProfileInput): BusinessProfileInput {
  return {
    name: input.name.trim(),
    category: input.category,
    location: input.location.trim(),
    logoUrl: input.logoUrl?.trim() || null,
    contactPhone: input.contactPhone?.trim() || null,
    contactEmail: input.contactEmail?.trim() || null,
  };
}

/** Public business details for the customer pages (mock mode). */
export function mockPublicBusiness(businessId: string): Business | null {
  return load().accounts.find((a) => a.business?.id === businessId)?.business ?? null;
}

function simulatedFailure(): ApiError | null {
  if (typeof window === "undefined" || window.sessionStorage.getItem(FAIL_FLAG) !== "1") return null;
  return new ApiError("INTERNAL", "Something went wrong on our side. Please try again.", 500);
}

/** Loyalty data for a business, from the shared mock store (see mock-store.ts). */
function loyaltyData(businessId: string): { campaigns: Campaign[]; events: LoyaltyEvent[] } {
  const { campaigns, events, memberships } = loyaltySnapshot(businessId, Date.now());
  const members = memberCounts(events, memberships);
  return { campaigns: campaigns.map((c) => toWireCampaign(c, members.get(c.id) ?? 0)), events };
}

function overviewFrom(campaigns: Campaign[], events: LoyaltyEvent[]): MerchantOverview {
  const issued = events.reduce((sum, e) => sum + issuedPoints(e), 0);
  const redeemed = events.reduce((sum, e) => sum + redeemedPoints(e), 0);
  const count = (status: LoyaltyEvent["chainTx"]["status"]) =>
    events.filter((e) => e.chainTx.status === status).length;
  return {
    customerCount: new Set(events.map((e) => e.customerId)).size,
    pointsIssued: issued,
    pointsRedeemed: redeemed,
    pointsOutstanding: issued - redeemed,
    rewardsRedeemed: events.filter((e) => e.type === "REDEEM").length,
    activeCampaigns: campaigns.filter((c) => c.status === "ACTIVE").length,
    chain: {
      pending: count("PENDING") + count("NOT_SUBMITTED"),
      failed: count("FAILED"),
      confirmed: count("CONFIRMED"),
    },
    recentEvents: events.slice(0, RECENT_EVENTS_MAX),
  };
}

/** Runs a mock handler after the usual latency, turning its throw into a rejection. */
function settleMock<T>(produce: () => T): Promise<T> {
  const failure = simulatedFailure();
  if (failure) return fail(failure);
  try {
    return delay(produce());
  } catch (error) {
    return fail(error instanceof ApiError ? error : new ApiError("INTERNAL", "Something went wrong on our side. Please try again.", 500));
  }
}

const unauthenticated = () =>
  new ApiError("UNAUTHENTICATED", "Your session has ended. Please log in again.", 401);

export function createMockApi(): Api {
  return {
    async getHealth() {
      return { status: "ok", network: "preprod", chainProvider: "UP", version: "mock" };
    },
    async register({ email, password, business }) {
      const db = load();
      const normalisedEmail = email.trim().toLowerCase();
      if (db.accounts.some((a) => a.user.email === normalisedEmail)) {
        return fail(
          new ApiError("EMAIL_TAKEN", "An account with this email already exists.", 409),
        );
      }
      const now = new Date().toISOString();
      const businessId = newId("biz");
      const account: MockAccount = {
        password,
        user: {
          id: newId("usr"),
          email: normalisedEmail,
          role: "MERCHANT_OWNER",
          businessId,
          createdAt: now,
        },
        business: {
          ...normaliseProfile(business),
          id: businessId,
          status: "ACTIVE",
          createdAt: now,
        },
      };
      db.accounts.push(account);
      save(db);
      return delay(authResponse(account));
    },

    async login({ email, password }) {
      const db = load();
      const account = db.accounts.find(
        (a) => a.user.email === email.trim().toLowerCase() && a.password === password,
      );
      if (!account) {
        return fail(new ApiError("UNAUTHENTICATED", "Email or password is incorrect.", 401));
      }
      if (account.business?.status === "SUSPENDED") {
        return fail(
          new ApiError("MERCHANT_SUSPENDED", "This business account is suspended.", 403),
        );
      }
      return delay(authResponse(account));
    },

    async me(token) {
      const account = accountForToken(load(), token);
      if (!account) return fail(unauthenticated());
      return delay({ user: account.user, business: account.business });
    },

    async updateBusinessProfile(token, body) {
      const db = load();
      const account = accountForToken(db, token);
      if (!account || !account.business) return fail(unauthenticated());
      account.business = { ...account.business, ...normaliseProfile(body) };
      save(db);
      return delay(account.business);
    },

    async getMerchantOverview(token) {
      const account = accountForToken(load(), token);
      if (!account?.business) return fail(unauthenticated());
      const failure = simulatedFailure();
      if (failure) return fail(failure);
      const { campaigns, events } = loyaltyData(account.business.id);
      return delay(overviewFrom(campaigns, events));
    },

    async listCampaigns(token, status) {
      const account = accountForToken(load(), token);
      if (!account?.business) return fail(unauthenticated());
      const failure = simulatedFailure();
      if (failure) return fail(failure);
      const { campaigns } = loyaltyData(account.business.id);
      return delay({ items: status ? campaigns.filter((c) => c.status === status) : campaigns });
    },

    async listEvents(token, params = {}) {
      const account = accountForToken(load(), token);
      if (!account?.business) return fail(unauthenticated());
      const failure = simulatedFailure();
      if (failure) return fail(failure);
      let { events } = loyaltyData(account.business.id);
      if (params.campaignId) events = events.filter((e) => e.campaignId === params.campaignId);
      if (params.membershipId) events = events.filter((e) => e.membershipId === params.membershipId);
      const limit = Math.min(Math.max(params.limit ?? EVENTS_PAGE_DEFAULT, 1), EVENTS_PAGE_MAX);
      const start = params.cursor ? Number(params.cursor) || 0 : 0;
      const items = events.slice(start, start + limit);
      const next = start + limit < events.length ? String(start + limit) : null;
      return delay({ items, nextCursor: next });
    },

    async lookupCustomer(token, code) {
      const account = accountForToken(load(), token);
      if (!account?.business) return fail(unauthenticated());
      const merchant = { businessId: account.business.id, userId: account.user.id };
      return settleMock(() => mockLookupCustomer(merchant, code, Date.now()));
    },

    async redeemReward(token, body, idempotencyKey) {
      const account = accountForToken(load(), token);
      if (!account?.business) return fail(unauthenticated());
      const merchant = { businessId: account.business.id, userId: account.user.id };
      return settleMock(() => mockRedeemReward(merchant, body, idempotencyKey, Date.now()));
    },

    async getTokenHolding(customerToken, membershipId) {
      return settleMock(() => mockTokenHolding(customerToken, membershipId, Date.now()));
    },
  };
}
