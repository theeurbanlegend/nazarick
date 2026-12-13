import { config } from 'dotenv';
import { resolve } from 'node:path';

config({ path: resolve(__dirname, '../../.env'), quiet: true });

if (!process.env.TEST_DATABASE_URL) {
  throw new Error(
    'TEST_DATABASE_URL is not set. Add it to backend/.env (e.g. postgres://jirani:jirani@localhost:5433/jiranipoints_test).',
  );
}

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.FAKE_CHAIN_FOUND_AFTER_MS = '0';
process.env.FAKE_CHAIN_FAIL_RATE = '0';
process.env.CHAIN_ANCHOR = 'fake';
process.env.CHAIN_MODEL = 'tokens';
process.env.BATCH_MAX_ACTIONS = '';
process.env.BATCH_MAX_AGE_MINUTES = '';
process.env.BLOCKCHAIN_PROVIDER = 'fake';
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = 'e2e-test-jwt-secret-0123456789abcdef-0123456789';
}
