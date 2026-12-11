import { randomUUID } from 'crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

export const SEED_FIXTURE: {
  admin: { email: string; password: string };
  merchant: { email: string; password: string };
} = JSON.parse(
  readFileSync(
    resolve(__dirname, '../../src/database/seed/seed-fixture.json'),
    'utf8',
  ),
);

export async function login(
  http: Http,
  email: string,
  password: string,
): Promise<string> {
  const res = await http.post(`${API}/auth/login`).send({ email, password });
  expectResponseToMatchContract(res, 'POST', '/auth/login');
  expect(res.status).toBe(200);
  return res.body.token;
}

export async function seedDemoData(
  http: Http,
): Promise<{ status: number; body: any }> {
  const res = await http.post(`${API}/dev/seed`);
  expectResponseToMatchContract(res, 'POST', '/dev/seed');
  return res;
}

export async function seedAndLoginAdmin(http: Http): Promise<string> {
  const res = await seedDemoData(http);
  expect(res.status).toBe(200);
  return login(http, SEED_FIXTURE.admin.email, SEED_FIXTURE.admin.password);
}

let phoneCounter = 0;
export const kenyanPhone = (): string =>
  `+2547${String(30_000_000 + phoneCounter++)}`;

export async function joinCustomer(
  http: Http,
  joinCode: string,
  displayName = 'Achieng',
  phone: string = kenyanPhone(),
): Promise<Record<string, any>> {
  const res = await joinCampaign(
    http,
    joinCode,
    joinBody({ displayName, contact: { type: 'PHONE', value: phone } }),
  );
  expect(res.status).toBe(201);
  return res.body;
}

export const newKey = (): string => randomUUID();

export async function earn(
  http: Http,
  token: string | null,
  membershipId: string,
  body: Record<string, unknown> = {},
  key: string | null = randomUUID(),
): Promise<{ status: number; body: any }> {
  let req = http.post(`${API}/loyalty/earn`);
  if (token) req = req.set(bearer(token));
  if (key) req = req.set(IDEMPOTENCY_KEY_HEADER, key);
  const res = await req.send({ membershipId, ...body });
  expectResponseToMatchContract(res, 'POST', '/loyalty/earn');
  return res;
}

export async function redeem(
  http: Http,
  token: string | null,
  membershipId: string,
  body: Record<string, unknown> = {},
  key: string | null = randomUUID(),
): Promise<{ status: number; body: any }> {
  let req = http.post(`${API}/loyalty/redeem`);
  if (token) req = req.set(bearer(token));
  if (key) req = req.set(IDEMPOTENCY_KEY_HEADER, key);
  const res = await req.send({ membershipId, ...body });
  expectResponseToMatchContract(res, 'POST', '/loyalty/redeem');
  return res;
}

export async function lookup(
  http: Http,
  token: string | null,
  code?: string,
): Promise<{ status: number; body: any }> {
  let req = http.get(`${API}/customers/lookup`);
  if (code !== undefined) req = req.query({ code });
  if (token) req = req.set(bearer(token));
  const res = await req;
  expectResponseToMatchContract(res, 'GET', '/customers/lookup');
  return res;
}

export async function getEvent(
  http: Http,
  eventId: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: any }> {
  const res = await http.get(`${API}/loyalty/events/${eventId}`).set(headers);
  expectResponseToMatchContract(res, 'GET', '/loyalty/events/{eventId}');
  return res;
}

export async function listEvents(
  http: Http,
  token: string | null,
  query: Record<string, unknown> = {},
): Promise<{ status: number; body: any }> {
  let req = http.get(`${API}/loyalty/events`).query(query);
  if (token) req = req.set(bearer(token));
  const res = await req;
  expectResponseToMatchContract(res, 'GET', '/loyalty/events');
  return res;
}

export async function setStatus(
  http: Http,
  adminToken: string,
  merchantId: string,
  status: string,
): Promise<{ status: number; body: any }> {
  const res = await http
    .patch(`${API}/admin/merchants/${merchantId}`)
    .set(bearer(adminToken))
    .send({ status });
  expectResponseToMatchContract(res, 'PATCH', '/admin/merchants/{merchantId}');
  return res;
}
