/**
 * Types hand-written from docs/api/openapi.yaml (components/schemas).
 * Keep field names and enums identical to the contract.
 */

export type ErrorCode =
  | "VALIDATION_FAILED"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "MERCHANT_SUSPENDED"
  | "NOT_FOUND"
  | "EMAIL_TAKEN"
  | "CAMPAIGN_PAUSED"
  | "CAMPAIGN_LOCKED"
  | "INSUFFICIENT_POINTS"
  | "POINTS_CONFIRMING"
  | "IDEMPOTENCY_CONFLICT"
  | "RATE_LIMITED"
  | "INTERNAL";

/** Wire shape of every error body. */
export interface ErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
}

/** Thrown by every Api implementation; UI branches on `code`, shows `message`. */
export class ApiError extends Error {
  readonly code: ErrorCode | "NETWORK";
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode | "NETWORK",
    message: string,
    status = 0,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export type Role = "MERCHANT_OWNER" | "ADMIN";

export type MerchantStatus = "ACTIVE" | "SUSPENDED";

export type BusinessCategory =
  | "BARBERSHOP"
  | "SALON"
  | "CAFE"
  | "RESTAURANT"
  | "BOUTIQUE"
  | "CAR_WASH"
  | "OTHER";

export interface User {
  id: string;
  email: string;
  role: Role;
  businessId: string | null;
  createdAt: string;
}

export interface BusinessProfileInput {
  name: string;
  category: BusinessCategory;
  location: string;
  logoUrl?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
}

export interface Business extends BusinessProfileInput {
  id: string;
  status: MerchantStatus;
  createdAt: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  business: BusinessProfileInput;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthResponse {
  token: string;
  user: User;
  business: Business | null;
}

export interface AuthMe {
  user: User;
  business: Business | null;
}

/** ChainTx.status of a loyalty event (used from Stage 2 onwards). */
export interface Health {
  status: "ok";
  network: Network;
  chainProvider: "UP" | "DOWN";
  version: string;
}

export type ChainStatus = "NOT_SUBMITTED" | "PENDING" | "CONFIRMED" | "FAILED";

export type Network = "preprod" | "preview" | "mainnet" | "devnet";

export interface EarningRule {
  /** PER_VISIT: `value` points per eligible purchase. PER_AMOUNT: 1 point per `value` KSh. */
  type: "PER_VISIT" | "PER_AMOUNT";
  value: number;
}

export type CampaignStatus = "DRAFT" | "ACTIVE" | "PAUSED";

export interface Campaign {
  id: string;
  businessId: string;
  name: string;
  earningRule: EarningRule;
  rewardThreshold: number;
  rewardDescription: string;
  terms: string | null;
  status: CampaignStatus;
  joinCode: string;
  joinUrl: string;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export type EventType = "EARN" | "REDEEM" | "ADJUSTMENT";

export interface ChainTx {
  status: ChainStatus;
  network: Network;
  /** Null while queued. Never fabricated by the frontend. */
  txHash: string | null;
  explorerUrl: string | null;
  submittedAt: string | null;
  confirmedAt: string | null;
  errorCode: string | null;
}

export interface LoyaltyEvent {
  id: string;
  type: EventType;
  membershipId: string;
  campaignId: string;
  businessId: string;
  customerId: string;
  customerDisplayName: string;
  /** Positive for EARN, negative for REDEEM. */
  pointsDelta: number;
  purchaseReference: string | null;
  actorUserId: string;
  createdAt: string;
  chainTx: ChainTx;
}

export interface EventPage {
  items: LoyaltyEvent[];
  nextCursor: string | null;
}

export interface MerchantOverview {
  customerCount: number;
  pointsIssued: number;
  pointsRedeemed: number;
  pointsOutstanding: number;
  rewardsRedeemed: number;
  activeCampaigns: number;
  chain: { pending: number; failed: number; confirmed: number };
  /** At most 10, newest first. */
  recentEvents: LoyaltyEvent[];
}

export interface ListEventsParams {
  campaignId?: string;
  membershipId?: string;
  cursor?: string;
  limit?: number;
}

// ---------------------------------------------------------------------------
// Customers, memberships, redemption and the points token.
// Source: docs/api/openapi.yaml on origin/feat/backend (CIP-113 points token).

/** Ledger decision (b): only confirmed points can be spent. total = spendable + pending. */
export interface Balance {
  total: number;
  /** Earned points whose transaction isn't CONFIRMED yet (NOT_SUBMITTED or PENDING). */
  pending: number;
  /** Confirmed earned points minus all redemptions. */
  spendable: number;
}

export interface Progress {
  current: number;
  threshold: number;
  percent: number;
  rewardsAvailable: number;
}

export interface Membership {
  id: string;
  campaignId: string;
  customerId: string;
  balance: Balance;
  progress: Progress;
  joinedAt: string;
}

export interface Customer {
  id: string;
  displayName: string;
  /** Short code staff can type if the QR can't be scanned. */
  customerCode: string;
  /** String to render as the customer's QR code. */
  qrPayload: string;
  createdAt: string;
}

export interface CampaignRef {
  id: string;
  name: string;
  status: CampaignStatus;
  rewardThreshold: number;
  rewardDescription: string;
}

/** GET /customers/lookup — only this merchant's campaigns. */
export interface LookupResult {
  customer: Customer;
  memberships: { membership: Membership; campaign: CampaignRef }[];
}

export interface RedeemRequest {
  membershipId: string;
}

export interface Redemption {
  id: string;
  membershipId: string;
  campaignId: string;
  eventId: string;
  rewardDescriptionSnapshot: string;
  redeemedBy: string;
  redeemedAt: string;
}

export interface RedeemResponse {
  event: LoyaltyEvent;
  redemption: Redemption;
  membership: Membership;
}

/** `details` of a 409 POINTS_CONFIRMING. */
export interface PointsConfirmingDetails {
  spendable: number;
  pending: number;
  required: number;
  /** Estimate of when the batch carrying the pending points will have confirmed. */
  retryAfterSeconds: number;
}

/**
 * GET /customer/me/memberships/{membershipId}/holding ("Verify on Cardano").
 * 404 while the membership has no confirmed position (its first batch hasn't confirmed).
 */
export interface TokenHolding {
  membershipId: string;
  network: Network;
  /** Policy ID of the platform's CIP-113 points token (hex). */
  policyId: string;
  /** Asset name of this campaign's points (hex). */
  assetName: string;
  /** Points held in the membership's on-chain position. */
  quantity: number;
  /** Whether the position also holds the campaign's membership token. */
  membershipToken: boolean;
  /** Bech32 address of the membership's position (no personal data). */
  positionAddress: string;
  /** The position's current UTxO, as `txHash#index`. */
  utxoRef: string;
  /** Null when the network has no public explorer (e.g. a local devnet). */
  explorerUrl: string | null;
  /** Balance of the membership's CONFIRMED events in the ledger. */
  confirmedBalance: number;
  /** True when `quantity` equals `confirmedBalance`. */
  matchesLedger: boolean;
  /** When the position was read from the chain. */
  asOf: string;
}
