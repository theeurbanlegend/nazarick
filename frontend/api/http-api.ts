import type { Api } from "./api";
import { ApiError, type ErrorBody } from "./types";

/**
 * Real backend adapter. The only file that performs HTTP requests.
 */
export function createHttpApi(baseUrl: string): Api {
  const root = baseUrl.replace(/\/+$/, "");

  async function request<T>(
    method: "GET" | "POST" | "PUT",
    path: string,
    options: { token?: string; body?: unknown } = {},
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    if (options.token) headers.Authorization = `Bearer ${options.token}`;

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
        err?.code ?? "INTERNAL",
        err?.message ?? "Something went wrong on our side. Please try again.",
        response.status,
        err?.details,
      );
    }
    return data as T;
  }

  return {
    register: (body) => request("POST", "/auth/register", { body }),
    login: (body) => request("POST", "/auth/login", { body }),
    me: (token) => request("GET", "/auth/me", { token }),
    updateBusinessProfile: (token, body) =>
      request("PUT", "/business/profile", { token, body }),
  };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
