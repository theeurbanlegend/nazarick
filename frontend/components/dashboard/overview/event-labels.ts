import type { LoyaltyEvent } from "@/api/types";

export function activityLabel(e: LoyaltyEvent): string {
  if (e.type === "EARN") return "Visit recorded";
  if (e.type === "REDEEM") return "Reward redeemed";
  return e.purchaseReference ? `Adjustment · ${e.purchaseReference}` : "Points adjusted";
}

export function pointsLabel(delta: number): string {
  return `${delta > 0 ? "+" : "−"}${Math.abs(delta)}`;
}
