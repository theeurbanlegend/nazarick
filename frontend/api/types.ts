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
export type ChainStatus = "NOT_SUBMITTED" | "PENDING" | "CONFIRMED" | "FAILED";
