import { randomUUID } from 'crypto';
import {
  AUTHORIZATION_HEADER,
  BEARER_PREFIX,
  CUSTOMER_TOKEN_HEADER,
  IDEMPOTENCY_KEY_HEADER,
} from '../../src/common/constants';
import { API } from './app';
import { expectResponseToMatchContract } from './openapi-validator';

export type Http = ReturnType<typeof import('supertest')>;

export interface MerchantFixture {
  token: string;
  user: { id: string; email: string; role: string; businessId: string };
  business: { id: string; name: string };
  email: string;
  password: string;
}

let counter = 0;
const uniq = () => `${Date.now().toString(36)}${(counter++).toString(36)}`;

export const bearer = (token: string): Record<string, string> => ({
  [AUTHORIZATION_HEADER]: `${BEARER_PREFIX}${token}`,
});

export const customerHeader = (token: string): Record<string, string> => ({
  [CUSTOMER_TOKEN_HEADER]: token,
});

export function registerBody(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    email: `njeri.${uniq()}@mamanjeris.co.ke`,
    password: 'Chapati2026!',
    ...overrides,
    business: {
      name: "Mama Njeri's Kitchen",
      category: 'RESTAURANT',
      location: 'Tom Mboya St, Nairobi',
      contactPhone: '+254722000111',
      ...((overrides.business as object) ?? {}),
    },
  };
}

export async function registerMerchant(
  http: Http,
  overrides: Record<string, unknown> = {},
): Promise<MerchantFixture> {
  const body = registerBody(overrides);
  const res = await http.post(`${API}/auth/register`).send(body);
  expectResponseToMatchContract(res, 'POST', '/auth/register');
  expect(res.status).toBe(201);
  return {
    token: res.body.token,
    user: res.body.user,
    business: res.body.business,
    email: body.email as string,
    password: body.password as string,
  };
}

export function campaignBody(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    name: 'Chai na Mandazi Rewards',
    earningRule: { type: 'PER_VISIT', value: 1 },
    rewardThreshold: 10,
    rewardDescription: 'One free chai and mandazi',
    terms: 'One reward per visit.',
    ...overrides,
  };
}

export async function createCampaign(
  http: Http,
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<Record<string, any>> {
  const res = await http
    .post(`${API}/campaigns`)
    .set(bearer(token))
    .send(campaignBody(overrides));
  expectResponseToMatchContract(res, 'POST', '/campaigns');
  expect(res.status).toBe(201);
  return res.body;
}

export function joinBody(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    displayName: 'Achieng',
    contact: { type: 'PHONE', value: '+254712345678' },
    consent: true,
    ...overrides,
  };
}

export async function joinCampaign(
  http: Http,
  joinCode: string,
  body: Record<string, unknown> = joinBody(),
  key: string = randomUUID(),
): Promise<{ status: number; body: any }> {
  const res = await http
    .post(`${API}/public/campaigns/${joinCode}/join`)
    .set(IDEMPOTENCY_KEY_HEADER, key)
    .send(body);
  expectResponseToMatchContract(
    res,
    'POST',
    '/public/campaigns/{joinCode}/join',
  );
  return res;
}
