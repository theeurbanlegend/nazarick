import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_ACCOUNT } from "@/lib/constants";
import { earnPoints } from "@/lib/loyalty-service";
import { createMockApi } from "./mock-api";
import { CHAIN_READ_LAG_MS, mockCustomerToken, POINTS_POLICY_ID } from "./mock-loyalty";
import { customerCodeFor } from "./mock-seed";
import { ApiError, type PointsConfirmingDetails } from "./types";

vi.mock("@/lib/constants", async (original) => ({
  ...(await original<typeof import("@/lib/constants")>()),
  MOCK_LATENCY_MS: 0,
}));

// Seeded Aura Cuts customers (see api/mock-seed.ts).
const BRIAN = { index: 0, name: "Brian Mwangi" };
const DAVID = { index: 2, name: "David Kamau" };
const SHARON = { index: 4, name: "Sharon Atieno" };
const WANJIRU = { index: 26, name: "Wanjiru Kariuki" };
const AMINA = { index: 27, name: "Amina Hassan" };
const code = (c: { index: number; name: string }) => customerCodeFor(c.name, c.index);
const membership = (c: { index: number }) => `mem_demo_${c.index}`;

const api = createMockApi();
let token = "";

async function rejection(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e;
    throw e;
  }
  throw new Error("expected the call to fail");
}

beforeAll(async () => {
  token = (await api.login({ email: DEMO_ACCOUNT.email, password: DEMO_ACCOUNT.password })).token;
});
beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-13T09:15:20Z") }));
afterEach(() => vi.useRealTimers());

describe("mock getTokenHolding", () => {
  it("returns a holding that matches the ledger", async () => {
    const h = await api.getTokenHolding(mockCustomerToken(code(DAVID)), membership(DAVID));
    expect(h).toMatchObject({
      membershipId: membership(DAVID),
      network: "preprod",
      policyId: POINTS_POLICY_ID,
      quantity: 100,
      confirmedBalance: 100,
      matchesLedger: true,
      membershipToken: true,
      explorerUrl: `https://preprod.cardanoscan.io/tokenPolicy/${POINTS_POLICY_ID}`,
    });
    expect(h.assetName).toMatch(/^[0-9a-f]+$/);
    expect(h.utxoRef).toMatch(/^[0-9a-f]{64}#\d+$/);
    expect(h.positionAddress).toMatch(/^addr_test1/);
    expect(Date.parse(h.asOf)).toBe(Date.now());
  });

  it("returns a holding still catching up after a batch just confirmed", async () => {
    const h = await api.getTokenHolding(mockCustomerToken(code(SHARON)), membership(SHARON));
    expect(h.confirmedBalance).toBe(40);
    expect(h.quantity).toBe(30);
    expect(h.matchesLedger).toBe(false);
  });

  it("catches up once the chain read reflects a batch made in the app", async () => {
    const merchant = { businessId: "biz_demo_aura", userId: "usr_demo_aura" };
    await earnPoints(merchant, { membershipId: membership(DAVID) }, crypto.randomUUID());
    vi.setSystemTime(Date.now() + 61_000); // the visit's batch has confirmed
    const catchingUp = await api.getTokenHolding(mockCustomerToken(code(DAVID)), membership(DAVID));
    expect(catchingUp).toMatchObject({ quantity: 100, confirmedBalance: 110, matchesLedger: false });
    vi.setSystemTime(Date.now() + CHAIN_READ_LAG_MS);
    const caughtUp = await api.getTokenHolding(mockCustomerToken(code(DAVID)), membership(DAVID));
    expect(caughtUp).toMatchObject({ quantity: 110, confirmedBalance: 110, matchesLedger: true });
  });

  it("is 404 until the membership's first batch confirms", async () => {
    const e = await rejection(api.getTokenHolding(mockCustomerToken(code(AMINA)), membership(AMINA)));
    expect(e).toMatchObject({ code: "NOT_FOUND", status: 404 });
  });

  it("refuses another customer's membership and an unknown token", async () => {
    expect(await rejection(api.getTokenHolding(mockCustomerToken(code(DAVID)), membership(SHARON)))).toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await rejection(api.getTokenHolding("nope", membership(DAVID)))).toMatchObject({ code: "UNAUTHENTICATED" });
  });
});

describe("mock lookupCustomer", () => {
  it("returns the contract's LookupResult for a card code", async () => {
    const r = await api.lookupCustomer(token, code(DAVID).toLowerCase());
    expect(r.customer).toMatchObject({ displayName: DAVID.name, customerCode: code(DAVID), qrPayload: `jiranipoints:customer:${code(DAVID)}` });
    const club = r.memberships.find((m) => m.membership.id === membership(DAVID))!;
    expect(club.membership.balance).toEqual({ total: 100, pending: 0, spendable: 100 });
    expect(club.campaign).toMatchObject({ status: "ACTIVE", rewardThreshold: 100 });
  });

  it("is 404 for an unknown code", async () => {
    expect(await rejection(api.lookupCustomer(token, "JP-ZZZZ"))).toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("mock redeemReward", () => {
  it("redeems confirmed points; the redemption is queued for the next batch", async () => {
    const r = await api.redeemReward(token, { membershipId: membership(DAVID) }, crypto.randomUUID());
    expect(r.event).toMatchObject({ type: "REDEEM", pointsDelta: -100 });
    expect(r.event.chainTx.status).toBe("NOT_SUBMITTED");
    expect(r.membership.balance.spendable).toBe(0);
  });

  it("replays the same response for the same Idempotency-Key", async () => {
    const key = crypto.randomUUID();
    const a = await api.redeemReward(token, { membershipId: membership(DAVID) }, key);
    const b = await api.redeemReward(token, { membershipId: membership(DAVID) }, key);
    expect(b.redemption.id).toBe(a.redemption.id);
  });

  it("POINTS_CONFIRMING with a wait of hours for points in tonight's batch (no express path)", async () => {
    const e = await rejection(api.redeemReward(token, { membershipId: membership(WANJIRU) }, crypto.randomUUID()));
    expect(e.code).toBe("POINTS_CONFIRMING");
    const d = e.details as unknown as PointsConfirmingDetails;
    expect(d).toMatchObject({ spendable: 90, pending: 10, required: 100 });
    expect(d.retryAfterSeconds).toBeGreaterThan(180);
    // Asking again sends nothing early: the estimate only shrinks with time.
    const again = await rejection(api.redeemReward(token, { membershipId: membership(WANJIRU) }, crypto.randomUUID()));
    expect((again.details as unknown as PointsConfirmingDetails).retryAfterSeconds).toBeLessThanOrEqual(d.retryAfterSeconds);
  });

  it("earn → pending → POINTS_CONFIRMING within 180 s → spendable → redeem", async () => {
    const merchant = { businessId: "biz_demo_aura", userId: "usr_demo_aura" };
    // Brian has 75 confirmed points; three visits bring the total to 105.
    for (let i = 0; i < 3; i++) {
      const earned = await earnPoints(merchant, { membershipId: membership(BRIAN) }, crypto.randomUUID());
      expect(earned.event.chainTx.status).toBe("NOT_SUBMITTED");
    }
    const before = await api.lookupCustomer(token, code(BRIAN));
    expect(before.memberships.find((m) => m.membership.id === membership(BRIAN))!.membership.balance).toEqual({
      total: 105,
      pending: 30,
      spendable: 75,
    });

    const e = await rejection(api.redeemReward(token, { membershipId: membership(BRIAN) }, crypto.randomUUID()));
    expect(e.code).toBe("POINTS_CONFIRMING");
    expect((e.details as unknown as PointsConfirmingDetails).retryAfterSeconds).toBeLessThanOrEqual(180);

    vi.setSystemTime(Date.now() + 61_000);
    const after = await api.lookupCustomer(token, code(BRIAN));
    expect(after.memberships.find((m) => m.membership.id === membership(BRIAN))!.membership.balance.spendable).toBe(105);
    const r = await api.redeemReward(token, { membershipId: membership(BRIAN) }, crypto.randomUUID());
    expect(r.membership.balance.spendable).toBe(5);
  });

  it("keeps INSUFFICIENT_POINTS when even the total is short", async () => {
    const e = await rejection(api.redeemReward(token, { membershipId: membership(SHARON) }, crypto.randomUUID()));
    expect(e).toMatchObject({ code: "INSUFFICIENT_POINTS", status: 409 });
  });
});

describe("mock chain lifecycle", () => {
  it("includes a failed Cardano record that is never credited", async () => {
    const { items } = await api.listEvents(token, { limit: 100 });
    const page2 = await api.listEvents(token, { limit: 100, cursor: "100" });
    const failed = [...items, ...page2.items].filter((e) => e.chainTx.status === "FAILED");
    expect(failed.length).toBeGreaterThan(0);
    expect(failed.every((e) => e.chainTx.confirmedAt === null && e.chainTx.txHash === null)).toBe(true);
  });

  it("never invents a transaction hash", async () => {
    const { items } = await api.listEvents(token, { limit: 100 });
    expect(items.every((e) => e.chainTx.txHash === null && e.chainTx.explorerUrl === null)).toBe(true);
  });

  it("has no proof endpoint", () => {
    expect("getBalanceProof" in api).toBe(false);
  });
});
