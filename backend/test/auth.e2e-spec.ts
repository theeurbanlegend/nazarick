import { randomUUID } from 'crypto';
import { CUSTOMER_TOKEN_HEADER, ERROR_CODES } from '../src/common/constants';
import { API, createTestApp } from './support/app';
import { resetDatabase } from './support/db';
import {
  bearer,
  createCampaign,
  customerHeader,
  joinCampaign,
  registerBody,
  registerMerchant,
} from './support/fixtures';
import { expectResponseToMatchContract } from './support/openapi-validator';

describe('Auth, health and business profile', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDatabase(ctx.dataSource);
  });
  afterAll(async () => {
    await ctx.close();
  });

  describe('GET /health', () => {
    it('returns 200 matching the contract without auth', async () => {
      const res = await ctx.http.get(`${API}/health`);
      expectResponseToMatchContract(res, 'GET', '/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
    });
  });

  describe('POST /auth/register', () => {
    it('creates an account and business', async () => {
      const body = registerBody();
      const res = await ctx.http.post(`${API}/auth/register`).send(body);
      expectResponseToMatchContract(res, 'POST', '/auth/register');
      expect(res.status).toBe(201);
      expect(res.body.token).toEqual(expect.any(String));
      expect(res.body.user.email).toBe(body.email);
      expect(res.body.user.role).toBe('MERCHANT_OWNER');
      expect(res.body.user.businessId).toBe(res.body.business.id);
      expect(res.body.business.name).toBe("Mama Njeri's Kitchen");
      expect(res.body.business.status).toBe('ACTIVE');
    });

    it('rejects a duplicate email case-insensitively with 409 EMAIL_TAKEN', async () => {
      await registerMerchant(ctx.http, { email: 'wanjiru@kinyozi.co.ke' });
      const res = await ctx.http
        .post(`${API}/auth/register`)
        .send(registerBody({ email: 'Wanjiru@Kinyozi.CO.KE' }));
      expectResponseToMatchContract(res, 'POST', '/auth/register');
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe(ERROR_CODES.EMAIL_TAKEN);
    });

    it.each([
      ['invalid email', { email: 'not-an-email' }, 'email'],
      ['short password', { password: 'short' }, 'password'],
      ['missing business', { business: undefined }, 'business'],
      ['unknown extra field', { isAdmin: true }, 'isAdmin'],
    ])('rejects %s with 400 VALIDATION_FAILED', async (_n, patch, field) => {
      const body: Record<string, unknown> = { ...registerBody(), ...patch };
      if ('business' in patch) delete body.business;
      const res = await ctx.http.post(`${API}/auth/register`).send(body);
      expectResponseToMatchContract(res, 'POST', '/auth/register');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
      expect(res.body.error.details.field).toBe(field);
    });

    it('rejects an invalid business category with 400', async () => {
      const res = await ctx.http
        .post(`${API}/auth/register`)
        .send(registerBody({ business: { category: 'SPACESHIP' } }));
      expectResponseToMatchContract(res, 'POST', '/auth/register');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
    });
  });

  describe('POST /auth/login', () => {
    it('signs in with correct credentials', async () => {
      const m = await registerMerchant(ctx.http);
      const res = await ctx.http
        .post(`${API}/auth/login`)
        .send({ email: m.email, password: m.password });
      expectResponseToMatchContract(res, 'POST', '/auth/login');
      expect(res.status).toBe(200);
      expect(res.body.user.id).toBe(m.user.id);
      expect(res.body.business.id).toBe(m.business.id);
    });

    it('signs in with a differently-cased email', async () => {
      const m = await registerMerchant(ctx.http);
      const res = await ctx.http
        .post(`${API}/auth/login`)
        .send({ email: m.email.toUpperCase(), password: m.password });
      expectResponseToMatchContract(res, 'POST', '/auth/login');
      expect(res.status).toBe(200);
    });

    it('rejects a wrong password with 401 UNAUTHENTICATED', async () => {
      const m = await registerMerchant(ctx.http);
      const res = await ctx.http
        .post(`${API}/auth/login`)
        .send({ email: m.email, password: 'WrongPassword1' });
      expectResponseToMatchContract(res, 'POST', '/auth/login');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
    });

    it('rejects an unknown email with 401 UNAUTHENTICATED', async () => {
      const res = await ctx.http
        .post(`${API}/auth/login`)
        .send({ email: 'nobody@nowhere.co.ke', password: 'Chapati2026!' });
      expectResponseToMatchContract(res, 'POST', '/auth/login');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
    });

    it.each([
      ['missing password', { email: 'a@b.co' }],
      ['malformed email', { email: 'nope', password: 'Chapati2026!' }],
      ['empty body', {}],
    ])('rejects %s with 400', async (_n, body) => {
      const res = await ctx.http.post(`${API}/auth/login`).send(body);
      expectResponseToMatchContract(res, 'POST', '/auth/login');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
    });
  });

  describe('GET /auth/me', () => {
    it('returns the current user and business with a bearer token', async () => {
      const m = await registerMerchant(ctx.http);
      const res = await ctx.http.get(`${API}/auth/me`).set(bearer(m.token));
      expectResponseToMatchContract(res, 'GET', '/auth/me');
      expect(res.status).toBe(200);
      expect(res.body.user.id).toBe(m.user.id);
      expect(res.body.business.id).toBe(m.business.id);
    });

    it('rejects a missing token with 401', async () => {
      const res = await ctx.http.get(`${API}/auth/me`);
      expectResponseToMatchContract(res, 'GET', '/auth/me');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
    });

    it('rejects a garbage token with 401', async () => {
      const res = await ctx.http.get(`${API}/auth/me`).set(bearer('not.a.jwt'));
      expectResponseToMatchContract(res, 'GET', '/auth/me');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
    });

    it('rejects a customer token as merchant auth (header and bearer)', async () => {
      const m = await registerMerchant(ctx.http);
      const campaign = await createCampaign(ctx.http, m.token);
      const join = await joinCampaign(ctx.http, campaign.joinCode);
      const customerToken = join.body.customerToken;

      const viaHeader = await ctx.http
        .get(`${API}/auth/me`)
        .set(customerHeader(customerToken));
      expectResponseToMatchContract(viaHeader, 'GET', '/auth/me');
      expect(viaHeader.status).toBe(401);

      const viaBearer = await ctx.http
        .get(`${API}/auth/me`)
        .set(bearer(customerToken));
      expectResponseToMatchContract(viaBearer, 'GET', '/auth/me');
      expect(viaBearer.status).toBe(401);
      expect(viaBearer.body.error.code).toBe(ERROR_CODES.UNAUTHENTICATED);

      const campaigns = await ctx.http
        .get(`${API}/campaigns`)
        .set(bearer(customerToken));
      expectResponseToMatchContract(campaigns, 'GET', '/campaigns');
      expect(campaigns.status).toBe(401);
    });
  });

  describe('/business/profile', () => {
    const update = {
      name: 'Kinyozi Fresh Cuts',
      category: 'BARBERSHOP',
      location: 'Ngara Rd, Nairobi',
      logoUrl: 'https://cdn.kinyozi.co.ke/logo.png',
      contactPhone: '+254733987654',
      contactEmail: 'hello@kinyozi.co.ke',
    };

    it('GET returns the business', async () => {
      const m = await registerMerchant(ctx.http);
      const res = await ctx.http
        .get(`${API}/business/profile`)
        .set(bearer(m.token));
      expectResponseToMatchContract(res, 'GET', '/business/profile');
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(m.business.id);
    });

    it('PUT updates the business and persists it', async () => {
      const m = await registerMerchant(ctx.http);
      const res = await ctx.http
        .put(`${API}/business/profile`)
        .set(bearer(m.token))
        .send(update);
      expectResponseToMatchContract(res, 'PUT', '/business/profile');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject(update);
      expect(res.body.id).toBe(m.business.id);

      const get = await ctx.http
        .get(`${API}/business/profile`)
        .set(bearer(m.token));
      expectResponseToMatchContract(get, 'GET', '/business/profile');
      expect(get.body).toMatchObject(update);
    });

    it.each([
      ['name too short', { name: 'A' }, 'name'],
      ['bad category', { category: 'SPACESHIP' }, 'category'],
      ['bad contactEmail', { contactEmail: 'nope' }, 'contactEmail'],
      ['bad logoUrl', { logoUrl: 'not a url' }, 'logoUrl'],
    ])('PUT rejects %s with 400', async (_n, patch, field) => {
      const m = await registerMerchant(ctx.http);
      const res = await ctx.http
        .put(`${API}/business/profile`)
        .set(bearer(m.token))
        .send({ ...update, ...patch });
      expectResponseToMatchContract(res, 'PUT', '/business/profile');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
      expect(res.body.error.details.field).toBe(field);
    });

    it('PUT rejects a missing required field with 400', async () => {
      const m = await registerMerchant(ctx.http);
      const res = await ctx.http
        .put(`${API}/business/profile`)
        .set(bearer(m.token))
        .send({ name: 'Kinyozi Fresh Cuts' });
      expectResponseToMatchContract(res, 'PUT', '/business/profile');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
    });

    it('GET and PUT return 401 without auth', async () => {
      const get = await ctx.http.get(`${API}/business/profile`);
      expectResponseToMatchContract(get, 'GET', '/business/profile');
      expect(get.status).toBe(401);
      const put = await ctx.http.put(`${API}/business/profile`).send(update);
      expectResponseToMatchContract(put, 'PUT', '/business/profile');
      expect(put.status).toBe(401);
      expect(put.body.error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
    });

    it('does not accept the customer token header as auth', async () => {
      const res = await ctx.http
        .get(`${API}/business/profile`)
        .set(CUSTOMER_TOKEN_HEADER, randomUUID());
      expectResponseToMatchContract(res, 'GET', '/business/profile');
      expect(res.status).toBe(401);
    });
  });
});
