import type {
  AuthMe,
  AuthResponse,
  Business,
  BusinessProfileInput,
  Campaign,
  CampaignStatus,
  EventPage,
  ListEventsParams,
  LoginRequest,
  MerchantOverview,
  RegisterRequest,
} from "./types";

/**
 * One method per operation in docs/api/openapi.yaml.
 * It grows as screens need operations; nothing here goes beyond the contract.
 *
 * Every method rejects with `ApiError`.
 */
export interface Api {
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
}
