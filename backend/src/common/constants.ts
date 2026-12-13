export const APP_VERSION = '1.0.0';

export const API_PREFIX = 'api';
export const API_DEFAULT_VERSION = '1';

export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';
export const CUSTOMER_TOKEN_HEADER = 'x-customer-token';
export const AUTHORIZATION_HEADER = 'authorization';
export const BEARER_PREFIX = 'Bearer ';

export const ROLES = {
  MERCHANT_OWNER: 'MERCHANT_OWNER',
  ADMIN: 'ADMIN',
} as const;

export const TOKEN_TYPES = {
  MERCHANT: 'merchant',
  CUSTOMER: 'customer',
} as const;

export const ERROR_CODES = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  MERCHANT_SUSPENDED: 'MERCHANT_SUSPENDED',
  NOT_FOUND: 'NOT_FOUND',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  CAMPAIGN_PAUSED: 'CAMPAIGN_PAUSED',
  CAMPAIGN_LOCKED: 'CAMPAIGN_LOCKED',
  INSUFFICIENT_POINTS: 'INSUFFICIENT_POINTS',
  POINTS_CONFIRMING: 'POINTS_CONFIRMING',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL: 'INTERNAL',
} as const;
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export const PAGINATION = { DEFAULT_LIMIT: 20, MAX_LIMIT: 100 } as const;
export const CUSTOMER_RECENT_EVENTS_LIMIT = 20;
export const OVERVIEW_RECENT_EVENTS_LIMIT = 10;

export const PASSWORD_MIN_LENGTH = 8;
export const BCRYPT_ROUNDS = 10;

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
export const CUSTOMER_CODE = {
  PREFIX: 'JP-',
  RANDOM_LENGTH: 4,
  PATTERN: /^JP-[A-Z0-9]+$/,
} as const;
export const JOIN_CODE = {
  SLUG_MAX_LENGTH: 8,
  RANDOM_LENGTH: 3,
  FALLBACK_SLUG: 'JOIN',
} as const;
export const CODE_GENERATION_MAX_ATTEMPTS = 10;
export const QR_PAYLOAD_PREFIX = 'jiranipoints:customer:';
export const JOIN_PATH = '/join/';

export const PHONE_E164_PATTERN = /^\+[1-9]\d{7,14}$/;

export const LIMITS = {
  NAME_MIN: 2,
  NAME_MAX: 80,
  LOCATION_MAX: 120,
  REWARD_DESCRIPTION_MAX: 140,
  TERMS_MAX: 1000,
  DISPLAY_NAME_MAX: 40,
  PURCHASE_REFERENCE_MAX: 64,
} as const;

export const CHAIN_ANCHOR = 'CHAIN_ANCHOR';
export const BLOCKCHAIN_PROVIDER = 'BLOCKCHAIN_PROVIDER';
export const CHAIN_ANCHOR_ADAPTERS = {
  FAKE: 'fake',
  CARDANO: 'cardano',
} as const;
export const BLOCKCHAIN_PROVIDER_ADAPTERS = {
  FAKE: 'fake',
  DEMETER: 'demeter',
} as const;

export const CHAIN_MODELS = {
  TOKENS: 'tokens',
  CHECKPOINTS: 'checkpoints',
} as const;

export const CHAIN = {
  CONFIRMATION_DEPTH: 1,
  JOB_INTERVAL_MS: 5_000,
  SUBMIT_TIMEOUT_MS: 5_000,
  MAX_SUBMIT_ATTEMPTS: 10,
  PENDING_TIMEOUT_MS: 10 * 60_000,
  JOB_NAME: 'chain-confirmation',
  RETRY_BACKOFF_MS: 10_000,
  PROVIDER_HTTP_TIMEOUT_MS: 8_000,
  PROVIDER_TIP_CACHE_MS: 5_000,
} as const;

export const CHECKPOINT = {
  WINDOW_MINUTES: 60,
  EXPRESS_PER_MONTH: 10,
  // What a client is told to wait when its points ride a checkpoint already
  // on its way: about one submission plus confirmation on preprod.
  EXPRESS_RETRY_AFTER_SECONDS: 60,
  MINUTE_MS: 60_000,
} as const;

export const BATCH = {
  // About 80% of the 36 spent positions that fit one transaction
  // (cardano/spec/loyalty-points.md §9.1).
  MAX_ACTIONS: 25,
  MAX_AGE_MINUTES: 1440,
  // One submission plus confirmation on preprod.
  CONFIRM_ESTIMATE_SECONDS: 60,
  // How long after a transaction's validity ends it is given up: a block
  // made just before the limit can take this long to show up.
  EXPIRY_GRACE_MS: 2 * 60_000,
  // How long a confirmed batch is checked for a rollback. It covers the
  // transaction's validity and the grace after it.
  ROLLBACK_WATCH_MS: 10 * 60_000,
  MINUTE_MS: 60_000,
} as const;

export const CHAIN_ERROR_CODES = {
  PROVIDER_UNAVAILABLE: 'PROVIDER_UNAVAILABLE',
  TX_REJECTED: 'TX_REJECTED',
  SUBMIT_RETRIES_EXHAUSTED: 'SUBMIT_RETRIES_EXHAUSTED',
  CONFIRMATION_TIMEOUT: 'CONFIRMATION_TIMEOUT',
  LEDGER_DIVERGED: 'LEDGER_DIVERGED',
  ROLLED_BACK: 'ROLLED_BACK',
} as const;

export const EXPLORER_TX_URLS: Record<string, string | null> = {
  preprod: 'https://preprod.cardanoscan.io/transaction/',
  preview: 'https://preview.cardanoscan.io/transaction/',
  mainnet: 'https://cardanoscan.io/transaction/',
  devnet: null,
};

export const FAKE_CHAIN = {
  TX_HASH_BYTES: 32,
  FOUND_AFTER_MS: 10_000,
  BATCH_TTL_MS: 5 * 60_000,
  POLICY_ID: '0'.repeat(56),
  ADDRESS_PREFIX: 'addr_test1',
  // The fake chain publishes nothing, so its owner credentials need no secret.
  OWNER_SALT: 'fake-chain',
} as const;

export const NODE_ENV_PRODUCTION = 'production';
export const NODE_ENV_TEST = 'test';

export const SEED_FIXTURE_DEFAULT_PATH = 'src/database/seed/seed-fixture.json';

export const REDACTED_LOG_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-customer-token"]',
];

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const IDEMPOTENCY_SCOPE_PUBLIC = 'public';
export const IDEMPOTENT_OPERATION_KEY = 'idempotent-operation';

export const SEED = {
  DAY_MS: 24 * 60 * 60_000,
  EVENT_SPACING_MS: 60_000,
  SUBMIT_DELAY_MS: 3_000,
  CONFIRM_DELAY_MS: 45_000,
  TX_HASH_BYTES: 32,
} as const;
