import { z } from 'zod';
import {
  BATCH,
  BLOCKCHAIN_PROVIDER_ADAPTERS,
  CHAIN_ANCHOR_ADAPTERS,
  CHAIN_MODELS,
  CHECKPOINT,
} from '../common/constants';
import { Network } from '../common/types/enums';

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v === '' ? undefined : v));

// A blank line in .env means "use the default", not zero.
const blankAsDefault = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema);

export const envSchema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().int().positive().default(8081),
  FRONTEND_BASE_URL: z.url().default('http://localhost:3001'),

  DATABASE_URL: z.string().min(1),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CUSTOMER_TOKEN_EXPIRES_IN: z.string().default('365d'),

  DEFAULT_PHONE_COUNTRY_CODE: z
    .string()
    .regex(/^\d{1,3}$/)
    .default('254'),

  CARDANO_NETWORK: z.enum(Network).default(Network.PREPROD),
  CHAIN_ANCHOR: z
    .enum([CHAIN_ANCHOR_ADAPTERS.FAKE, CHAIN_ANCHOR_ADAPTERS.CARDANO])
    .default(CHAIN_ANCHOR_ADAPTERS.FAKE),
  BLOCKCHAIN_PROVIDER: z
    .enum([
      BLOCKCHAIN_PROVIDER_ADAPTERS.FAKE,
      BLOCKCHAIN_PROVIDER_ADAPTERS.DEMETER,
    ])
    .default(BLOCKCHAIN_PROVIDER_ADAPTERS.FAKE),
  CHAIN_MODEL: blankAsDefault(
    z
      .enum([CHAIN_MODELS.TOKENS, CHAIN_MODELS.CHECKPOINTS])
      .default(CHAIN_MODELS.TOKENS),
  ),
  BATCH_MAX_ACTIONS: blankAsDefault(
    z.coerce.number().int().min(1).default(BATCH.MAX_ACTIONS),
  ),
  BATCH_MAX_AGE_MINUTES: blankAsDefault(
    z.coerce.number().int().min(1).default(BATCH.MAX_AGE_MINUTES),
  ),
  CHECKPOINT_WINDOW_MINUTES: blankAsDefault(
    z.coerce.number().int().min(1).default(CHECKPOINT.WINDOW_MINUTES),
  ),
  EXPRESS_CHECKPOINTS_PER_MONTH: blankAsDefault(
    z.coerce.number().int().min(0).default(CHECKPOINT.EXPRESS_PER_MONTH),
  ),
  FAKE_CHAIN_FAIL_RATE: z.coerce.number().min(0).max(1).default(0),
  FAKE_CHAIN_FOUND_AFTER_MS: z.coerce.number().int().min(0).optional(),
  PLATFORM_OWNER_SALT: optionalString,
  DEMETER_API_URL: optionalString,
  DEMETER_API_KEY: optionalString,
  DEMETER_SUBMIT_API_URL: optionalString,
  DEMETER_SUBMIT_API_KEY: optionalString,
  ISSUER_MNEMONIC: optionalString,

  SEED_FIXTURE_PATH: optionalString,
});

const refinedEnvSchema = envSchema.superRefine((env, ctx) => {
  if (
    env.BLOCKCHAIN_PROVIDER === BLOCKCHAIN_PROVIDER_ADAPTERS.DEMETER &&
    !env.DEMETER_API_KEY &&
    !env.DEMETER_API_URL
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['DEMETER_API_KEY'],
      message: `set DEMETER_API_KEY or DEMETER_API_URL when BLOCKCHAIN_PROVIDER=${BLOCKCHAIN_PROVIDER_ADAPTERS.DEMETER}`,
    });
  }
  if (env.CHAIN_ANCHOR === CHAIN_ANCHOR_ADAPTERS.CARDANO) {
    const needed =
      env.CHAIN_MODEL === CHAIN_MODELS.TOKENS
        ? ([
            'ISSUER_MNEMONIC',
            'DEMETER_API_KEY',
            'PLATFORM_OWNER_SALT',
          ] as const)
        : (['ISSUER_MNEMONIC', 'DEMETER_API_KEY'] as const);
    for (const key of needed) {
      if (!env[key]) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `set ${key} when CHAIN_ANCHOR=${CHAIN_ANCHOR_ADAPTERS.CARDANO}`,
        });
      }
    }
  }
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = refinedEnvSchema.safeParse(raw);
  if (!result.success) {
    const problems = result.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return result.data;
}
