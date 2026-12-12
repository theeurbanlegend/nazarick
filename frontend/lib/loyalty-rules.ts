import type { CampaignRules } from "@/api/loyalty-model";
import { formatKes } from "./format";

/**
 * Points for one purchase, from the campaign's rules only. Staff never type a
 * points figure: the backend computes the same thing from `purchaseAmountKes`
 * (contract: POST /loyalty/earn).
 */
export interface EarnCalculation {
  /** True when the rules need the purchase amount (per-amount rate or a minimum spend). */
  needsAmount: boolean;
  points: number;
  /** Why this purchase can't earn points yet, or null. */
  error: string | null;
  /** Plain-language working, e.g. "10 points per visit + 9 points for KSh 450". */
  breakdown: string[];
}

export function calculateEarn(rules: CampaignRules, amountKes: number | null): EarnCalculation {
  const needsAmount = rules.kesPerPoint !== null || rules.minPurchaseKes !== null;
  const breakdown: string[] = [];
  if (needsAmount) {
    if (amountKes === null || !Number.isInteger(amountKes) || amountKes <= 0) {
      return { needsAmount, points: 0, error: "Enter the purchase amount in KSh.", breakdown };
    }
    if (rules.minPurchaseKes !== null && amountKes < rules.minPurchaseKes) {
      return {
        needsAmount,
        points: 0,
        error: `This campaign needs a minimum purchase of ${formatKes(rules.minPurchaseKes)}.`,
        breakdown,
      };
    }
  }
  let points = 0;
  if (rules.pointsPerVisit !== null) {
    points += rules.pointsPerVisit;
    breakdown.push(`${rules.pointsPerVisit} points for the visit`);
  }
  if (rules.kesPerPoint !== null && amountKes !== null) {
    const fromAmount = Math.floor(amountKes / rules.kesPerPoint);
    points += fromAmount;
    breakdown.push(`${fromAmount} points for ${formatKes(amountKes)} (1 per ${formatKes(rules.kesPerPoint)})`);
  }
  if (points <= 0) {
    return {
      needsAmount,
      points: 0,
      error: `This purchase is too small to earn a point (1 point per ${formatKes(rules.kesPerPoint ?? 1)}).`,
      breakdown,
    };
  }
  return { needsAmount, points, error: null, breakdown };
}

/**
 * Progress as a customer sees it: by their total balance (confirming points
 * included), while "ready" follows the spendable balance like the contract.
 */
export function cardProgress(total: number, spendable: number, threshold: number) {
  const safe = Math.max(threshold, 1);
  const ready = spendable >= safe;
  const unlocking = !ready && total >= safe;
  const current = total >= safe ? safe : Math.max(total, 0);
  return { current, threshold: safe, toGo: Math.max(safe - current, 0), ready, unlocking };
}
