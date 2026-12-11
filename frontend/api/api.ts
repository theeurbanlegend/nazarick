import type {
  AuthMe,
  AuthResponse,
  Business,
  BusinessProfileInput,
  LoginRequest,
  RegisterRequest,
} from "./types";

/**
 * One method per operation in docs/api/openapi.yaml.
 * Stage 1 covers auth and the business profile; later stages extend this
 * interface (campaigns, loyalty, merchant overview) as screens need them.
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
}
