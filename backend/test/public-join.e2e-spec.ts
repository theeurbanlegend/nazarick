import { randomUUID } from 'crypto';
import {
  CUSTOMER_CODE,
  ERROR_CODES,
  IDEMPOTENCY_KEY_HEADER,
  QR_PAYLOAD_PREFIX,
} from '../src/common/constants';
import { API, createTestApp } from './support/app';
import { resetDatabase } from './support/db';
import {
  bearer,
  createCampaign,
  customerHeader,
  joinBody,
  joinCampaign,
  registerMerchant,
} from './support/fixtures';
import { expectResponseToMatchContract } from './support/openapi-validator';

const JOIN_ROUTE = '/public/campaigns/{joinCode}/join';

describe('Public campaign and customer join', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let merchant: Awaited<ReturnType<typeof registerMerchant>>;
  let campaign: Record<string, any>;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDatabase(ctx.dataSource);
    merchant = await registerMerchant(ctx.http);
    campaign = await createCampaign(ctx.http, merchant.token);
  });
  afterAll(async () => {
    await ctx.close();
  });

  const phone = (value: string) =>
    joinBody({ contact: { type: 'PHONE', value } });
  const email = (value: string) =>
    joinBody({ contact: { type: 'EMAIL', value } });

  describe('GET /public/campaigns/{joinCode}', () => {
    const route = '/public/campaigns/{joinCode}';

    it('returns the public campaign without auth', async () => {
      const res = await ctx.http.get(
        `${API}/public/campaigns/${campaign.joinCode}`,
      );
      expectResponseToMatchContract(res, 'GET', route);
      expect(res.status).toBe(200);
      expect(res.body.joinCode).toBe(campaign.joinCode);
      expect(res.body.name).toBe(campaign.name);
      expect(res.body.business.name).toBe("Mama Njeri's Kitchen");
      expect(res.body.business.category).toBe('RESTAURANT');
    });

    it('resolves a lower-case join code', async () => {
      const res = await ctx.http.get(
        `${API}/public/campaigns/${campaign.joinCode.toLowerCase()}`,
      );
      expectResponseToMatchContract(res, 'GET', route);
      expect(res.status).toBe(200);
      expect(res.body.joinCode).toBe(campaign.joinCode);
    });

    it('returns 404 for an unknown code', async () => {
      const res = await ctx.http.get(`${API}/public/campaigns/NOPE-XXX`);
      expectResponseToMatchContract(res, 'GET', route);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });
  });

  describe('POST /public/campaigns/{joinCode}/join', () => {
    it('creates customer and membership on first join', async () => {
      const res = await joinCampaign(ctx.http, campaign.joinCode);
      expect(res.status).toBe(201);
      expect(res.body.customerToken).toEqual(expect.any(String));
      expect(res.body.customer.displayName).toBe('Achieng');
      expect(res.body.customer.customerCode).toMatch(CUSTOMER_CODE.PATTERN);
      expect(res.body.customer.qrPayload).toBe(
        `${QR_PAYLOAD_PREFIX}${res.body.customer.customerCode}`,
      );
      expect(res.body.membership.campaignId).toBe(campaign.id);
      expect(res.body.membership.customerId).toBe(res.body.customer.id);
      expect(res.body.membership.balance).toEqual({
        total: 0,
        pending: 0,
        spendable: 0,
      });
      expect(res.body.membership.progress.current).toBe(0);
      expect(res.body.membership.progress.rewardsAvailable).toBe(0);
      expect(res.body.campaign.joinCode).toBe(campaign.joinCode);
    });

    it('joins via a lower-case join code', async () => {
      const res = await joinCampaign(ctx.http, campaign.joinCode.toLowerCase());
      expect(res.status).toBe(201);
    });

    it('returns the same customer and membership with 200 for the same contact and a new key', async () => {
      const first = await joinCampaign(ctx.http, campaign.joinCode);
      const second = await joinCampaign(ctx.http, campaign.joinCode);
      expect(first.status).toBe(201);
      expect(second.status).toBe(200);
      expect(second.body.customer.id).toBe(first.body.customer.id);
      expect(second.body.membership.id).toBe(first.body.membership.id);
      expect(second.body.customerToken).toEqual(expect.any(String));
    });

    it('increments memberCount only once per customer', async () => {
      await joinCampaign(ctx.http, campaign.joinCode);
      await joinCampaign(ctx.http, campaign.joinCode);
      await joinCampaign(ctx.http, campaign.joinCode, phone('+254799000111'));
      const res = await ctx.http
        .get(`${API}/campaigns/${campaign.id}`)
        .set(bearer(merchant.token));
      expectResponseToMatchContract(res, 'GET', '/campaigns/{campaignId}');
      expect(res.body.memberCount).toBe(2);
    });

    it('normalises Kenyan phone formats to the same customer', async () => {
      const a = await joinCampaign(
        ctx.http,
        campaign.joinCode,
        phone('0712 345 678'),
      );
      const b = await joinCampaign(
        ctx.http,
        campaign.joinCode,
        phone('+254712345678'),
      );
      expect(a.status).toBe(201);
      expect(b.status).toBe(200);
      expect(b.body.customer.id).toBe(a.body.customer.id);
      expect(b.body.membership.id).toBe(a.body.membership.id);
    });

    it('normalises email case to the same customer', async () => {
      const a = await joinCampaign(
        ctx.http,
        campaign.joinCode,
        email('Amina@Example.COM'),
      );
      const b = await joinCampaign(
        ctx.http,
        campaign.joinCode,
        email('amina@example.com'),
      );
      expect(a.status).toBe(201);
      expect(b.status).toBe(200);
      expect(b.body.customer.id).toBe(a.body.customer.id);
    });

    it('reuses the customer when joining a second campaign', async () => {
      const second = await createCampaign(ctx.http, merchant.token, {
        name: 'Nyama Choma Fridays',
      });
      const a = await joinCampaign(ctx.http, campaign.joinCode);
      const b = await joinCampaign(ctx.http, second.joinCode);
      expect(a.status).toBe(201);
      expect(b.status).toBe(201);
      expect(b.body.customer.id).toBe(a.body.customer.id);
      expect(b.body.customer.customerCode).toBe(a.body.customer.customerCode);
      expect(b.body.membership.id).not.toBe(a.body.membership.id);
      expect(b.body.membership.campaignId).toBe(second.id);
    });

    describe('idempotency', () => {
      it('replays the original response for the same key and body', async () => {
        const key = randomUUID();
        const first = await joinCampaign(
          ctx.http,
          campaign.joinCode,
          joinBody(),
          key,
        );
        const replay = await joinCampaign(
          ctx.http,
          campaign.joinCode,
          joinBody(),
          key,
        );
        expect(first.status).toBe(201);
        expect(replay.status).toBe(200);
        expect(replay.body).toEqual(first.body);
      });

      it('rejects the same key with a different body with 409 IDEMPOTENCY_CONFLICT', async () => {
        const key = randomUUID();
        await joinCampaign(ctx.http, campaign.joinCode, joinBody(), key);
        const res = await joinCampaign(
          ctx.http,
          campaign.joinCode,
          phone('+254799000222'),
          key,
        );
        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe(ERROR_CODES.IDEMPOTENCY_CONFLICT);
      });

      it('rejects a missing key with 400 VALIDATION_FAILED', async () => {
        const res = await ctx.http
          .post(`${API}/public/campaigns/${campaign.joinCode}/join`)
          .send(joinBody());
        expectResponseToMatchContract(res, 'POST', JOIN_ROUTE);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
      });

      it('rejects a non-uuid key with 400 VALIDATION_FAILED', async () => {
        const res = await ctx.http
          .post(`${API}/public/campaigns/${campaign.joinCode}/join`)
          .set(IDEMPOTENCY_KEY_HEADER, 'not-a-uuid')
          .send(joinBody());
        expectResponseToMatchContract(res, 'POST', JOIN_ROUTE);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
      });
    });

    it('rejects joining a paused campaign with 409 CAMPAIGN_PAUSED', async () => {
      const paused = await ctx.http
        .patch(`${API}/campaigns/${campaign.id}`)
        .set(bearer(merchant.token))
        .send({ status: 'PAUSED' });
      expect(paused.status).toBe(200);
      const res = await joinCampaign(ctx.http, campaign.joinCode);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe(ERROR_CODES.CAMPAIGN_PAUSED);
    });

    it.each([
      ['consent false', { consent: false }],
      ['consent missing', { consent: undefined }],
      ['empty displayName', { displayName: '' }],
      ['displayName too long', { displayName: 'A'.repeat(41) }],
      ['unknown contact type', { contact: { type: 'FAX', value: '123' } }],
      [
        'malformed email contact',
        { contact: { type: 'EMAIL', value: 'nope' } },
      ],
      ['malformed phone contact', { contact: { type: 'PHONE', value: 'abc' } }],
      ['missing contact', { contact: undefined }],
      ['unknown field', { role: 'ADMIN' }],
    ])('rejects %s with 400 VALIDATION_FAILED', async (_n, overrides) => {
      const res = await joinCampaign(
        ctx.http,
        campaign.joinCode,
        joinBody(overrides),
      );
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
    });

    it('returns 404 for an unknown join code', async () => {
      const res = await joinCampaign(ctx.http, 'NOPE-XXX');
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });
  });

  describe('GET /customer/me', () => {
    const route = '/customer/me';

    it('lists all memberships with campaigns and no events', async () => {
      const second = await createCampaign(ctx.http, merchant.token, {
        name: 'Nyama Choma Fridays',
      });
      const a = await joinCampaign(ctx.http, campaign.joinCode);
      const b = await joinCampaign(ctx.http, second.joinCode);

      const res = await ctx.http
        .get(`${API}/customer/me`)
        .set(customerHeader(b.body.customerToken));
      expectResponseToMatchContract(res, 'GET', route);
      expect(res.status).toBe(200);
      expect(res.body.customer.id).toBe(a.body.customer.id);
      expect(res.body.recentEvents).toEqual([]);
      expect(
        res.body.memberships.map((m: any) => m.membership.id).sort(),
      ).toEqual([a.body.membership.id, b.body.membership.id].sort());
      const joinCodes = res.body.memberships.map(
        (m: any) => m.campaign.joinCode,
      );
      expect(joinCodes.sort()).toEqual(
        [campaign.joinCode, second.joinCode].sort(),
      );
    });

    it('works with the token from the first join after a re-join', async () => {
      const first = await joinCampaign(ctx.http, campaign.joinCode);
      await joinCampaign(ctx.http, campaign.joinCode);
      const res = await ctx.http
        .get(`${API}/customer/me`)
        .set(customerHeader(first.body.customerToken));
      expectResponseToMatchContract(res, 'GET', route);
      expect(res.status).toBe(200);
      expect(res.body.memberships).toHaveLength(1);
    });

    it('returns 401 without a token', async () => {
      const res = await ctx.http.get(`${API}/customer/me`);
      expectResponseToMatchContract(res, 'GET', route);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
    });

    it('returns 401 for an invalid token', async () => {
      const res = await ctx.http
        .get(`${API}/customer/me`)
        .set(customerHeader('garbage-token'));
      expectResponseToMatchContract(res, 'GET', route);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
    });

    it('returns 401 for a merchant JWT in the customer token header', async () => {
      const res = await ctx.http
        .get(`${API}/customer/me`)
        .set(customerHeader(merchant.token));
      expectResponseToMatchContract(res, 'GET', route);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
    });

    it('returns 401 for a merchant JWT as bearer', async () => {
      const res = await ctx.http
        .get(`${API}/customer/me`)
        .set(bearer(merchant.token));
      expectResponseToMatchContract(res, 'GET', route);
      expect(res.status).toBe(401);
    });
  });
});
