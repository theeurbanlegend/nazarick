/**
 * The only place that reads environment variables.
 * NEXT_PUBLIC_* values are inlined at build time, so they must be read by
 * their literal names.
 */
export type ApiMode = "mock" | "http";

const rawMode = process.env.NEXT_PUBLIC_API_MODE;
const rawBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

export const env = {
  apiMode: (rawMode === "http" ? "http" : "mock") as ApiMode,
  apiBaseUrl: (rawBaseUrl && rawBaseUrl.trim()) || "http://localhost:3000/api/v1",
} as const;
