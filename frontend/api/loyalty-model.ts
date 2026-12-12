import type { Balance } from "./ledger";
import type { BusinessCategory, LoyaltyEvent } from "./types";

/**
 * Frontend-only loyalty model used by the mock store (mock mode only).
 *
 * It carries fields the API contract doesn't have yet (campaign description,
 * category, extra earning rules, reward image, a "Completed" state and
 * customer contact details). `toWireCampaign` in mock-store.ts maps a record
 * back to the contract's `Campaign` for the existing mock API.
 */

export type CampaignLifecycle = "ACTIVE" | "PAUSED" | "COMPLETED";

export interface CampaignRules {
  /** Points per qualifying visit. */
  pointsPerVisit: number | null;
  /** 1 point per this many KSh spent. */
  kesPerPoint: number | null;
  /** Purchases below this amount (KSh) don't qualify. */
  minPurchaseKes: number | null;
  /** One-off points a customer gets when they join. */
  welcomeBonus: number | null;
}

export interface CampaignReward {
  name: string;
  description: string;
  /** Small data URL, stored in the browser only. */
  imageDataUrl: string | null;
}

export interface CampaignRecord {
  id: string;
  businessId: string;
  name: string;
  description: string;
  category: BusinessCategory;
  terms: string | null;
  rules: CampaignRules;
  reward: CampaignReward;
  /** Points needed for one reward. */
  rewardThreshold: number;
  lifecycle: CampaignLifecycle;
  joinCode: string;
  joinUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerRecord {
  id: string;
  businessId: string;
  name: string;
  phone: string | null;
  email: string | null;
  /** Short code on the customer's loyalty card and QR (contract: Customer.customerCode). */
  customerCode: string;
}

/** A customer who joined a campaign (through /join) before any points activity. */
export interface MembershipRecord {
  id: string;
  businessId: string;
  campaignId: string;
  customerId: string;
  joinedAt: string;
}

export interface LoyaltySnapshot {
  campaigns: CampaignRecord[];
  customers: CustomerRecord[];
  /** Newest first. */
  events: LoyaltyEvent[];
  /** Joins with no events yet (members are otherwise known from their events). */
  memberships: MembershipRecord[];
}

/** Fields a merchant can change after publishing. */
export type CampaignPatch = Partial<
  Pick<CampaignRecord, "name" | "description" | "category" | "terms" | "rewardThreshold" | "lifecycle">
> & {
  rules?: CampaignRules;
  reward?: CampaignReward;
};

export type NewCampaignInput = Pick<
  CampaignRecord,
  "name" | "description" | "category" | "terms" | "rules" | "reward" | "rewardThreshold"
>;

/** Contract `Progress`: spendable modulo threshold, or the threshold when a reward is available. */
export interface Progress {
  current: number;
  threshold: number;
  percent: number;
  rewardsAvailable: number;
}

/** Contract `Membership`. */
export interface Membership {
  id: string;
  campaignId: string;
  customerId: string;
  balance: Balance;
  progress: Progress;
  joinedAt: string;
}

/** Contract `EarnRequest`. Points are never sent: they come from the campaign rules. */
export interface EarnRequest {
  membershipId: string;
  purchaseAmountKes?: number;
  purchaseReference?: string | null;
}

/** Contract `RedeemRequest`. */
export interface RedeemRequest {
  membershipId: string;
}

/** Contract `EarnResponse`. */
export interface EarnResponse {
  event: LoyaltyEvent;
  membership: Membership;
}

/** Contract `Redemption`. */
export interface Redemption {
  id: string;
  membershipId: string;
  campaignId: string;
  eventId: string;
  rewardDescriptionSnapshot: string;
  redeemedBy: string;
  redeemedAt: string;
}

/** Contract `RedeemResponse`. */
export interface RedeemResponse {
  event: LoyaltyEvent;
  redemption: Redemption;
  membership: Membership;
}

/** Contract `JoinRequest` (public join page). */
export interface JoinRequest {
  displayName: string;
  contact: { type: "PHONE" | "EMAIL"; value: string };
  consent: true;
}
