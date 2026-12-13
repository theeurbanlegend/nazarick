import { STORAGE_KEYS } from "./constants";

/**
 * The customer's token (contract: `JoinResponse.customerToken`, sent as
 * X-Customer-Token). Kept on this device only; customers have no sign-in.
 */
export function getCustomerToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(STORAGE_KEYS.customerToken);
}

export function setCustomerToken(token: string) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEYS.customerToken, token);
}
