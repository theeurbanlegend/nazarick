import type { Api } from "./api";
import { ApiError, type ErrorBody } from "./types";

/**
 * Real backend adapter. The only file that performs HTTP requests.
 */
export interface RequestOptions {
  token?: string;
  customerToken?: string;
  idempotencyKey?: string;
  body?: unknown;
}

export type HttpRequest = <T>(
  method: "GET" | "POST" | "PUT" | "PATCH",
  path: string,
  options?: RequestOptions,
) => Promise<T>;

export function createHttpRequest(baseUrl: string): HttpRequest {
  const root = baseUrl.replace(/\/+$/, "");

  return async function request<T>(
    method: "GET" | "POST" | "PUT" | "PATCH",
    path: string,
    options: RequestOptions = {},
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    if (options.customerToken) headers["X-Customer-Token"] = options.customerToken;
    if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

    let response: Response;
    try {
      response = await fetch(`${root}${path}`, {
        method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    } catch {
      throw new ApiError(
        "NETWORK",
        "We couldn't reach JiraniPoints. Check your connection and try again.",
      );
    }

    const text = await response.text();
    const data: unknown = text ? safeJson(text) : null;

    if (!response.ok) {
      const err = (data as ErrorBody | null)?.error;
      throw new ApiError(
        err?.code ?? (response.status === 404 ? "NOT_FOUND" : "INTERNAL"),
        err?.message ?? "Something went wrong on our side. Please try again.",
        response.status,
        err?.details,
      );
    }
    return data as T;
  };
}

export function createHttpApi(baseUrl: string): Api {
  const request = createHttpRequest(baseUrl);

  return {
    getHealth: () => request("GET", "/health"),
    register: (body) => request("POST", "/auth/register", { body }),
    login: (body) => request("POST", "/auth/login", { body }),
    me: (token) => request("GET", "/auth/me", { token }),
    updateBusinessProfile: (token, body) =>
      request("PUT", "/business/profile", { token, body }),
    getMerchantOverview: (token) => request("GET", "/merchant/overview", { token }),
    listCampaigns: (token, status) =>
      request("GET", `/campaigns${query({ status })}`, { token }),
    listEvents: (token, params = {}) =>
      request("GET", `/loyalty/events${query({ ...params })}`, { token }),
    lookupCustomer: (token, code) => request("GET", `/customers/lookup${query({ code })}`, { token }),
    redeemReward: (token, body, idempotencyKey) =>
      request("POST", "/loyalty/redeem", { token, body, idempotencyKey }),
    getTokenHolding: (customerToken, membershipId) =>
      request("GET", `/customer/me/memberships/${encodeURIComponent(membershipId)}/holding`, { customerToken }),
  };
}

export function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
