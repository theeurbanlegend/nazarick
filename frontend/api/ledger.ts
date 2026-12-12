import type { LoyaltyEvent } from "./types";

/**
 * Ledger rules shared by every figure in the app (mock store, Overview,
 * campaign, customer, transaction and analytics screens), following
 * docs/api/openapi.yaml:
 * - an earn whose Cardano transaction FAILED is never credited, so it counts
 *   as neither a visit nor issued points;
 * - only CONFIRMED earns are spendable (ledger decision b); redemptions count
 *   as soon as they are made.
 */

export const isFailedEarn = (e: LoyaltyEvent) => e.pointsDelta > 0 && e.chainTx.status === "FAILED";

/** Points credited by this event (queued, confirming or confirmed). */
export const issuedPoints = (e: LoyaltyEvent) => (e.pointsDelta > 0 && !isFailedEarn(e) ? e.pointsDelta : 0);

export const redeemedPoints = (e: LoyaltyEvent) => (e.type === "REDEEM" ? -e.pointsDelta : 0);

/** A qualifying visit that was credited. */
export const isVisit = (e: LoyaltyEvent) => e.type === "EARN" && !isFailedEarn(e);

export const isRedemption = (e: LoyaltyEvent) => e.type === "REDEEM";

export interface Balance {
  /** spendable + pending */
  total: number;
  /** Earned points whose transaction isn't CONFIRMED yet. */
  pending: number;
  /** Confirmed earned points minus all redemptions. */
  spendable: number;
}

export function balanceOf(events: LoyaltyEvent[]): Balance {
  let confirmed = 0;
  let pending = 0;
  let redeemed = 0;
  for (const e of events) {
    if (e.pointsDelta < 0) redeemed += -e.pointsDelta;
    else if (e.chainTx.status === "CONFIRMED") confirmed += e.pointsDelta;
    else if (e.chainTx.status !== "FAILED") pending += e.pointsDelta;
  }
  const spendable = confirmed - redeemed;
  return { total: spendable + pending, pending, spendable };
}
