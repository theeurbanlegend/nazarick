import type {
  AuthMe,
  AuthResponse,
  Business,
  BusinessProfileInput,
  Campaign,
  CampaignStatus,
  EventPage,
  Health,
  ListEventsParams,
  LoginRequest,
  LookupResult,
  MerchantOverview,
  RedeemRequest,
  RedeemResponse,
  RegisterRequest,
  TokenHolding,
} from "./types";

/**
 * One method per operation in docs/api/openapi.yaml.
 * It grows as screens need operations; nothing here goes beyond the contract.
 *
 * Every method rejects with `ApiError`.
 */
export interface Api {
  /** GET /health (no auth). Also wakes a backend that has gone idle. */
  getHealth(): Promise<Health>;
  /** POST /auth/register */
  register(body: RegisterRequest): Promise<AuthResponse>;
  /** POST /auth/login */
  login(body: LoginRequest): Promise<AuthResponse>;
  /** GET /auth/me */
  me(token: string): Promise<AuthMe>;
  /** PUT /business/profile */
  updateBusinessProfile(token: string, body: BusinessProfileInput): Promise<Business>;
  /** GET /merchant/overview */
  getMerchantOverview(token: string): Promise<MerchantOverview>;
  /** GET /campaigns */
  listCampaigns(token: string, status?: CampaignStatus): Promise<{ items: Campaign[] }>;
  /** GET /loyalty/events (newest first, cursor-paginated) */
  listEvents(token: string, params?: ListEventsParams): Promise<EventPage>;
  /** GET /customers/lookup?code= (staff, by the code on the customer's card or QR) */
  lookupCustomer(token: string, code: string): Promise<LookupResult>;
  /**
   * POST /loyalty/redeem. `idempotencyKey` is one UUID per user action; reuse it
   * only to resend the same action. 409 POINTS_CONFIRMING / INSUFFICIENT_POINTS
   * carry `details` (see PointsConfirmingDetails).
   */
  redeemReward(token: string, body: RedeemRequest, idempotencyKey: string): Promise<RedeemResponse>;
  /**
   * GET /customer/me/memberships/{membershipId}/holding, with the customer's
   * X-Customer-Token. 404 (NOT_FOUND) until the membership's first batch confirms.
   */
  getTokenHolding(customerToken: string, membershipId: string): Promise<TokenHolding>;
}
