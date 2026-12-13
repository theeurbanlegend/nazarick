import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type LookupResult, type RedeemResponse } from "@/api/types";
import { createRedeemFlow, POLL_INTERVAL_MS, POLL_TIMEOUT_MS, type RedeemFlowState } from "./redeem-flow";

const target = { membershipId: "mem_1", customerCode: "JP-AB12", rewardThreshold: 100 };

const response = { event: { id: "evt_1", chainTx: { status: "NOT_SUBMITTED" } } } as unknown as RedeemResponse;

function lookup(spendable: number): LookupResult {
  return {
    customer: { id: "cus_1", displayName: "Otieno", customerCode: "JP-AB12", qrPayload: "jiranipoints:customer:JP-AB12", createdAt: "" },
    memberships: [
      {
        membership: {
          id: "mem_1",
          campaignId: "cmp_1",
          customerId: "cus_1",
          balance: { spendable, pending: 100 - spendable, total: 100 },
          progress: { current: spendable, threshold: 100, percent: spendable, rewardsAvailable: 0 },
          joinedAt: "",
        },
        campaign: { id: "cmp_1", name: "Club", status: "ACTIVE", rewardThreshold: 100, rewardDescription: "Free cut" },
      },
    ],
  };
}

const confirming = (retryAfterSeconds: number) =>
  new ApiError("POINTS_CONFIRMING", "Still confirming", 409, { spendable: 90, pending: 10, required: 100, retryAfterSeconds });

function setup() {
  const states: RedeemFlowState[] = [];
  let n = 0;
  const api = { redeemReward: vi.fn(), lookupCustomer: vi.fn() };
  const flow = createRedeemFlow({
    api,
    token: "tok",
    target,
    onChange: (s) => states.push(s),
    newKey: () => `key-${++n}`,
  });
  return { api, flow, states, last: () => states.at(-1) };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("redeem flow", () => {
  it("completes a plain redemption without polling", async () => {
    const { api, flow, last } = setup();
    api.redeemReward.mockResolvedValue(response);
    flow.redeem();
    await vi.advanceTimersByTimeAsync(0);
    expect(last()).toEqual({ status: "done", response });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.lookupCustomer).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("short wait: polls every 5 s and retries with a new key once spendable covers the threshold", async () => {
    const { api, flow, last } = setup();
    api.redeemReward.mockRejectedValueOnce(confirming(60)).mockResolvedValueOnce(response);
    api.lookupCustomer.mockResolvedValueOnce(lookup(90)).mockResolvedValueOnce(lookup(90)).mockResolvedValue(lookup(100));

    flow.redeem();
    await vi.advanceTimersByTimeAsync(0);
    expect(last()).toMatchObject({ status: "recording", pending: 10 });

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS - 1);
    expect(api.lookupCustomer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(api.lookupCustomer).toHaveBeenCalledTimes(1);
    expect(api.lookupCustomer).toHaveBeenCalledWith("tok", "JP-AB12");
    expect(api.redeemReward).toHaveBeenCalledTimes(1); // not retried before spendable is reached

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(api.lookupCustomer).toHaveBeenCalledTimes(2);
    expect(api.redeemReward).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(api.lookupCustomer).toHaveBeenCalledTimes(3);
    expect(api.redeemReward).toHaveBeenCalledTimes(2);
    const [firstKey, secondKey] = api.redeemReward.mock.calls.map((c) => c[2]);
    expect(firstKey).toBe("key-1");
    expect(secondKey).not.toBe(firstKey);
    expect(last()).toEqual({ status: "done", response });

    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.lookupCustomer).toHaveBeenCalledTimes(3); // no polling after success
  });

  it("gives up after 5 minutes without retrying", async () => {
    const { api, flow, last } = setup();
    api.redeemReward.mockRejectedValue(confirming(180));
    api.lookupCustomer.mockResolvedValue(lookup(90));
    flow.redeem();
    await vi.advanceTimersByTimeAsync(POLL_TIMEOUT_MS - 1);
    expect(last()?.status).toBe("recording");
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(last()).toEqual({ status: "timedOut" });
    expect(api.redeemReward).toHaveBeenCalledTimes(1);
    const polls = api.lookupCustomer.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.lookupCustomer).toHaveBeenCalledTimes(polls);
  });

  it("keeps the 5-minute limit when a retry meets POINTS_CONFIRMING again", async () => {
    const { api, flow, last } = setup();
    api.redeemReward.mockRejectedValue(confirming(60));
    api.lookupCustomer.mockResolvedValue(lookup(100));
    flow.redeem();
    await vi.advanceTimersByTimeAsync(POLL_TIMEOUT_MS - 1);
    expect(last()?.status).toBe("recording");
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(last()).toEqual({ status: "timedOut" });
    const attempts = api.redeemReward.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.redeemReward).toHaveBeenCalledTimes(attempts);
  });

  it("long wait: no polling and no automatic retry", async () => {
    const { api, flow, last } = setup();
    api.redeemReward.mockRejectedValue(confirming(181));
    flow.redeem();
    await vi.advanceTimersByTimeAsync(0);
    expect(last()).toEqual({ status: "waitLater", seconds: 181 });
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(api.lookupCustomer).not.toHaveBeenCalled();
    expect(api.redeemReward).toHaveBeenCalledTimes(1);
  });

  it("ignores a second press while a redemption is in flight or recording", async () => {
    const { api, flow } = setup();
    api.redeemReward.mockRejectedValueOnce(confirming(30));
    api.lookupCustomer.mockResolvedValue(lookup(90));
    flow.redeem();
    flow.redeem();
    await vi.advanceTimersByTimeAsync(0);
    flow.redeem();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.redeemReward).toHaveBeenCalledTimes(1);
  });

  it("stops polling when cancelled", async () => {
    const { api, flow } = setup();
    api.redeemReward.mockRejectedValue(confirming(30));
    api.lookupCustomer.mockResolvedValue(lookup(100));
    flow.redeem();
    await vi.advanceTimersByTimeAsync(0);
    flow.cancel();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.lookupCustomer).not.toHaveBeenCalled();
    expect(api.redeemReward).toHaveBeenCalledTimes(1);
  });

  it("keeps INSUFFICIENT_POINTS as an error, and resends with the same key only after a network error", async () => {
    const { api, flow, last } = setup();
    api.redeemReward
      .mockRejectedValueOnce(new ApiError("NETWORK", "offline"))
      .mockRejectedValueOnce(new ApiError("INSUFFICIENT_POINTS", "Needs 10 more points", 409, { spendable: 90, pending: 0, required: 100 }));
    flow.redeem();
    await vi.advanceTimersByTimeAsync(0);
    expect(last()).toMatchObject({ status: "error", code: "NETWORK" });
    flow.redeem();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.redeemReward.mock.calls[1][2]).toBe(api.redeemReward.mock.calls[0][2]);
    expect(last()).toMatchObject({ status: "error", code: "INSUFFICIENT_POINTS", message: "Needs 10 more points" });
    expect(api.lookupCustomer).not.toHaveBeenCalled();
  });
});
