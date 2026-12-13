import { afterEach, describe, expect, it, vi } from "vitest";
import { createHttpApi } from "./http-api";
import { ApiError } from "./types";

const BASE = "http://api.test/api/v1/";

function stubFetch(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => new Response(body === undefined ? "" : JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("http Api", () => {
  it("getTokenHolding sends X-Customer-Token to the holding endpoint", async () => {
    const fetchMock = stubFetch(200, { quantity: 8 });
    await expect(createHttpApi(BASE).getTokenHolding("cust-token", "mem 1")).resolves.toEqual({ quantity: 8 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://api.test/api/v1/customer/me/memberships/mem%201/holding");
    expect(init.method).toBe("GET");
    expect((init.headers as Record<string, string>)["X-Customer-Token"]).toBe("cust-token");
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("maps a 404 to NOT_FOUND, even without an error body", async () => {
    stubFetch(404, undefined);
    const error = await createHttpApi(BASE).getTokenHolding("t", "m").catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: "NOT_FOUND", status: 404 });
  });

  it("redeemReward sends the Idempotency-Key and bearer token", async () => {
    const fetchMock = stubFetch(201, { ok: true });
    await createHttpApi(BASE).redeemReward("merchant-token", { membershipId: "mem_1" }, "key-123");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://api.test/api/v1/loyalty/redeem");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ membershipId: "mem_1" }));
    const headers = init.headers as Record<string, string>;
    expect(headers["Idempotency-Key"]).toBe("key-123");
    expect(headers.Authorization).toBe("Bearer merchant-token");
  });

  it("keeps POINTS_CONFIRMING details from the error body", async () => {
    stubFetch(409, {
      error: { code: "POINTS_CONFIRMING", message: "Confirming", details: { spendable: 8, pending: 2, required: 10, retryAfterSeconds: 60 } },
    });
    const error = await createHttpApi(BASE).redeemReward("t", { membershipId: "m" }, "k").catch((e) => e);
    expect(error).toMatchObject({ code: "POINTS_CONFIRMING", status: 409, details: { retryAfterSeconds: 60 } });
  });

  it("lookupCustomer queries by code", async () => {
    const fetchMock = stubFetch(200, { customer: {}, memberships: [] });
    await createHttpApi(BASE).lookupCustomer("t", "JP-7K3Q");
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe("http://api.test/api/v1/customers/lookup?code=JP-7K3Q");
  });

  it("reports a network failure instead of falling back to mock data", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(createHttpApi(BASE).getTokenHolding("t", "m")).rejects.toMatchObject({ code: "NETWORK" });
  });
});
