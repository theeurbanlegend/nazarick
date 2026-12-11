import { randomUUID } from 'crypto';
import { ERROR_CODES } from '../src/common/constants';
import { API, createTestApp } from './support/app';
import { resetDatabase } from './support/db';
import {
  bearer,
  campaignBody,
  createCampaign,
  joinCampaign,
  registerMerchant,
  seedAndLoginAdmin,
  setStatus,
} from './support/fixtures';
import { expectResponseToMatchContract } from './support/openapi-validator';

describe('Campaigns', () => {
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

  const patch = (token: string, id: string, body: Record<string, unknown>) =>
    ctx.http.patch(`${API}/campaigns/${id}`).set(bearer(token)).send(body);

  describe('POST /campaigns', () => {
    it('creates an ACTIVE campaign with join code and url', async () => {
      const m = await registerMerchant(ctx.http);
      const res = await ctx.http
        .post(`${API}/campaigns`)
        .set(bearer(m.token))
        .send(campaignBody());
      expectResponseToMatchContract(res, 'POST', '/campaigns');
      expect(res.status).toBe(201);
      expect(res.body.joinCode).toMatch(/^[A-Z0-9]+-[A-Z0-9]+$/);
      expect(res.body.joinUrl.endsWith(`/join/${res.body.joinCode}`)).toBe(
        true,
      );
      expect(res.body.memberCount).toBe(0);
      expect(res.body.status).toBe('ACTIVE');
      expect(res.body.businessId).toBe(m.business.id);
      expect(res.body.rewardThreshold).toBe(10);
    });

    it('accepts DRAFT status on create', async () => {
      const m = await registerMerchant(ctx.http);
      const res = await ctx.http
        .post(`${API}/campaigns`)
        .set(bearer(m.token))
        .send(campaignBody({ status: 'DRAFT' }));
      expectResponseToMatchContract(res, 'POST', '/campaigns');
      expect(res.status).toBe(201);
      expect(res.body.status).toBe('DRAFT');
    });

    it('generates distinct join codes for same-named campaigns', async () => {
      const m = await registerMerchant(ctx.http);
      const a = await createCampaign(ctx.http, m.token);
      const b = await createCampaign(ctx.http, m.token);
      expect(a.joinCode).not.toBe(b.joinCode);
    });

    it.each([
      ['rewardThreshold 0', { rewardThreshold: 0 }, 'rewardThreshold'],
      [
        'earningRule.value 0',
        { earningRule: { type: 'PER_VISIT', value: 0 } },
        'earningRule.value',
      ],
      [
        'earningRule.type unknown',
        { earningRule: { type: 'PER_MOON', value: 1 } },
        'earningRule.type',
      ],
      ['status PAUSED on create', { status: 'PAUSED' }, 'status'],
      ['name too short', { name: 'A' }, 'name'],
      ['unknown field', { memberCount: 5 }, 'memberCount'],
    ])('rejects %s with 400', async (_n, overrides, field) => {
      const m = await registerMerchant(ctx.http);
      const res = await ctx.http
        .post(`${API}/campaigns`)
        .set(bearer(m.token))
        .send(campaignBody(overrides));
      expectResponseToMatchContract(res, 'POST', '/campaigns');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
      expect(res.body.error.details.field).toBe(field);
    });

    it.each(['name', 'earningRule', 'rewardThreshold', 'rewardDescription'])(
      'rejects missing %s with 400',
      async (field) => {
        const m = await registerMerchant(ctx.http);
        const body = campaignBody();
        delete body[field];
        const res = await ctx.http
          .post(`${API}/campaigns`)
          .set(bearer(m.token))
          .send(body);
        expectResponseToMatchContract(res, 'POST', '/campaigns');
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
        expect(res.body.error.details.field).toBe(field);
      },
    );

    it('returns 400 for an unknown status filter', async () => {
      const m = await registerMerchant(ctx.http);
      const res = await ctx.http
        .get(`${API}/campaigns?status=ARCHIVED`)
        .set(bearer(m.token));
      expectResponseToMatchContract(res, 'GET', '/campaigns');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
      expect(res.body.error.details.field).toBe('status');
    });

    it('returns 401 without auth', async () => {
      const res = await ctx.http.post(`${API}/campaigns`).send(campaignBody());
      expectResponseToMatchContract(res, 'POST', '/campaigns');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
    });
  });

  describe('GET /campaigns', () => {
    it('lists only the caller campaigns', async () => {
      const a = await registerMerchant(ctx.http);
      const b = await registerMerchant(ctx.http, {
        business: { name: 'Kinyozi Fresh Cuts', category: 'BARBERSHOP' },
      });
      const mine = await createCampaign(ctx.http, a.token);
      await createCampaign(ctx.http, b.token, { name: '10th cut free' });

      const res = await ctx.http.get(`${API}/campaigns`).set(bearer(a.token));
      expectResponseToMatchContract(res, 'GET', '/campaigns');
      expect(res.status).toBe(200);
      expect(res.body.items.map((c: { id: string }) => c.id)).toEqual([
        mine.id,
      ]);
    });

    it('returns an empty list for a merchant with no campaigns', async () => {
      const m = await registerMerchant(ctx.http);
      const res = await ctx.http.get(`${API}/campaigns`).set(bearer(m.token));
      expectResponseToMatchContract(res, 'GET', '/campaigns');
      expect(res.body).toEqual({ items: [] });
    });

    it('filters by status', async () => {
      const m = await registerMerchant(ctx.http);
      const active = await createCampaign(ctx.http, m.token);
      const toPause = await createCampaign(ctx.http, m.token, {
        name: 'Weekend Nyama Choma',
      });
      const paused = await patch(m.token, toPause.id, { status: 'PAUSED' });
      expect(paused.status).toBe(200);

      const res = await ctx.http
        .get(`${API}/campaigns?status=PAUSED`)
        .set(bearer(m.token));
      expectResponseToMatchContract(res, 'GET', '/campaigns');
      expect(res.status).toBe(200);
      expect(res.body.items.map((c: { id: string }) => c.id)).toEqual([
        toPause.id,
      ]);

      const act = await ctx.http
        .get(`${API}/campaigns?status=ACTIVE`)
        .set(bearer(m.token));
      expectResponseToMatchContract(act, 'GET', '/campaigns');
      expect(act.body.items.map((c: { id: string }) => c.id)).toEqual([
        active.id,
      ]);
    });

    it('returns 401 without auth', async () => {
      const res = await ctx.http.get(`${API}/campaigns`);
      expectResponseToMatchContract(res, 'GET', '/campaigns');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /campaigns/{campaignId}', () => {
    it('returns the campaign', async () => {
      const m = await registerMerchant(ctx.http);
      const c = await createCampaign(ctx.http, m.token);
      const res = await ctx.http
        .get(`${API}/campaigns/${c.id}`)
        .set(bearer(m.token));
      expectResponseToMatchContract(res, 'GET', '/campaigns/{campaignId}');
      expect(res.status).toBe(200);
      expect(res.body).toEqual(c);
    });

    it("returns 404 NOT_FOUND for another merchant's campaign", async () => {
      const a = await registerMerchant(ctx.http);
      const b = await registerMerchant(ctx.http);
      const c = await createCampaign(ctx.http, a.token);
      const res = await ctx.http
        .get(`${API}/campaigns/${c.id}`)
        .set(bearer(b.token));
      expectResponseToMatchContract(res, 'GET', '/campaigns/{campaignId}');
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('returns 404 for a non-uuid id', async () => {
      const m = await registerMerchant(ctx.http);
      const res = await ctx.http
        .get(`${API}/campaigns/not-a-uuid`)
        .set(bearer(m.token));
      expectResponseToMatchContract(res, 'GET', '/campaigns/{campaignId}');
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('returns 404 for an unknown uuid', async () => {
      const m = await registerMerchant(ctx.http);
      const res = await ctx.http
        .get(`${API}/campaigns/${randomUUID()}`)
        .set(bearer(m.token));
      expectResponseToMatchContract(res, 'GET', '/campaigns/{campaignId}');
      expect(res.status).toBe(404);
    });

    it('returns 401 without auth', async () => {
      const m = await registerMerchant(ctx.http);
      const c = await createCampaign(ctx.http, m.token);
      const res = await ctx.http.get(`${API}/campaigns/${c.id}`);
      expectResponseToMatchContract(res, 'GET', '/campaigns/{campaignId}');
      expect(res.status).toBe(401);
    });

    it('reflects memberCount after a customer joins', async () => {
      const m = await registerMerchant(ctx.http);
      const c = await createCampaign(ctx.http, m.token);
      const join = await joinCampaign(ctx.http, c.joinCode);
      expect(join.status).toBe(201);
      const res = await ctx.http
        .get(`${API}/campaigns/${c.id}`)
        .set(bearer(m.token));
      expectResponseToMatchContract(res, 'GET', '/campaigns/{campaignId}');
      expect(res.body.memberCount).toBe(1);
    });
  });

  describe('PATCH /campaigns/{campaignId}', () => {
    const route = '/campaigns/{campaignId}';

    it('pauses and resumes a campaign', async () => {
      const m = await registerMerchant(ctx.http);
      const c = await createCampaign(ctx.http, m.token);
      const paused = await patch(m.token, c.id, { status: 'PAUSED' });
      expectResponseToMatchContract(paused, 'PATCH', route);
      expect(paused.status).toBe(200);
      expect(paused.body.status).toBe('PAUSED');
      expect(paused.body.joinCode).toBe(c.joinCode);

      const resumed = await patch(m.token, c.id, { status: 'ACTIVE' });
      expectResponseToMatchContract(resumed, 'PATCH', route);
      expect(resumed.status).toBe(200);
      expect(resumed.body.status).toBe('ACTIVE');
    });

    it('rejects an empty body with 400', async () => {
      const m = await registerMerchant(ctx.http);
      const c = await createCampaign(ctx.http, m.token);
      const res = await patch(m.token, c.id, {});
      expectResponseToMatchContract(res, 'PATCH', route);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
    });

    it.each([
      ['rewardThreshold 0', { rewardThreshold: 0 }],
      ['unknown field', { joinCode: 'HACKED-123' }],
      ['bad status', { status: 'DELETED' }],
    ])('rejects %s with 400', async (_n, body) => {
      const m = await registerMerchant(ctx.http);
      const c = await createCampaign(ctx.http, m.token);
      const res = await patch(m.token, c.id, body);
      expectResponseToMatchContract(res, 'PATCH', route);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
    });

    it('allows a rule change when there are no members', async () => {
      const m = await registerMerchant(ctx.http);
      const c = await createCampaign(ctx.http, m.token);
      const res = await patch(m.token, c.id, {
        rewardThreshold: 15,
        earningRule: { type: 'PER_AMOUNT', value: 100 },
      });
      expectResponseToMatchContract(res, 'PATCH', route);
      expect(res.status).toBe(200);
      expect(res.body.rewardThreshold).toBe(15);
      expect(res.body.earningRule).toEqual({ type: 'PER_AMOUNT', value: 100 });
    });

    describe('with members', () => {
      let token: string;
      let campaign: Record<string, any>;

      beforeEach(async () => {
        const m = await registerMerchant(ctx.http);
        token = m.token;
        campaign = await createCampaign(ctx.http, token);
        const join = await joinCampaign(ctx.http, campaign.joinCode);
        expect(join.status).toBe(201);
      });

      it('rejects a rewardThreshold change with 409 CAMPAIGN_LOCKED', async () => {
        const res = await patch(token, campaign.id, { rewardThreshold: 20 });
        expectResponseToMatchContract(res, 'PATCH', route);
        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe(ERROR_CODES.CAMPAIGN_LOCKED);
      });

      it('rejects an earningRule change with 409 CAMPAIGN_LOCKED', async () => {
        const res = await patch(token, campaign.id, {
          earningRule: { type: 'PER_AMOUNT', value: 50 },
        });
        expectResponseToMatchContract(res, 'PATCH', route);
        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe(ERROR_CODES.CAMPAIGN_LOCKED);
      });

      it('still allows renaming', async () => {
        const res = await patch(token, campaign.id, {
          name: 'Chai Lovers Club',
        });
        expectResponseToMatchContract(res, 'PATCH', route);
        expect(res.status).toBe(200);
        expect(res.body.name).toBe('Chai Lovers Club');
        expect(res.body.memberCount).toBe(1);
      });

      it('allows rewardThreshold set to the same value', async () => {
        const res = await patch(token, campaign.id, {
          rewardThreshold: campaign.rewardThreshold,
        });
        expectResponseToMatchContract(res, 'PATCH', route);
        expect(res.status).toBe(200);
        expect(res.body.rewardThreshold).toBe(campaign.rewardThreshold);
      });

      it('allows an identical earningRule', async () => {
        const res = await patch(token, campaign.id, {
          earningRule: campaign.earningRule,
        });
        expectResponseToMatchContract(res, 'PATCH', route);
        expect(res.status).toBe(200);
      });

      it('allows pausing', async () => {
        const res = await patch(token, campaign.id, { status: 'PAUSED' });
        expectResponseToMatchContract(res, 'PATCH', route);
        expect(res.status).toBe(200);
        expect(res.body.status).toBe('PAUSED');
      });
    });

    it("returns 404 for another merchant's campaign", async () => {
      const a = await registerMerchant(ctx.http);
      const b = await registerMerchant(ctx.http);
      const c = await createCampaign(ctx.http, a.token);
      const res = await patch(b.token, c.id, { name: 'Stolen Campaign' });
      expectResponseToMatchContract(res, 'PATCH', route);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('returns 404 for a non-uuid id', async () => {
      const m = await registerMerchant(ctx.http);
      const res = await patch(m.token, 'nope', { name: 'Anything Goes' });
      expectResponseToMatchContract(res, 'PATCH', route);
      expect(res.status).toBe(404);
    });

    it('returns 401 without auth', async () => {
      const m = await registerMerchant(ctx.http);
      const c = await createCampaign(ctx.http, m.token);
      const res = await ctx.http
        .patch(`${API}/campaigns/${c.id}`)
        .send({ status: 'PAUSED' });
      expectResponseToMatchContract(res, 'PATCH', route);
      expect(res.status).toBe(401);
    });
  });

  describe('suspended merchant', () => {
    it('can read but not change campaigns or the business profile', async () => {
      const m = await registerMerchant(ctx.http);
      const campaign = await createCampaign(ctx.http, m.token);
      const admin = await seedAndLoginAdmin(ctx.http);
      await setStatus(ctx.http, admin, m.business.id, 'SUSPENDED');

      const writes = [
        [
          'POST',
          '/campaigns',
          ctx.http
            .post(`${API}/campaigns`)
            .set(bearer(m.token))
            .send(campaignBody({ name: 'Mid-week Special' })),
        ],
        [
          'PATCH',
          '/campaigns/{campaignId}',
          ctx.http
            .patch(`${API}/campaigns/${campaign.id}`)
            .set(bearer(m.token))
            .send({ name: 'Renamed' }),
        ],
        [
          'PUT',
          '/business/profile',
          ctx.http.put(`${API}/business/profile`).set(bearer(m.token)).send({
            name: 'Renamed Business',
            category: 'BARBERSHOP',
            location: 'Kilimani, Nairobi',
          }),
        ],
      ] as const;
      for (const [method, path, request] of writes) {
        const res = await request;
        expectResponseToMatchContract(res, method, path);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe(ERROR_CODES.MERCHANT_SUSPENDED);
      }

      const list = await ctx.http.get(`${API}/campaigns`).set(bearer(m.token));
      expect(list.status).toBe(200);
      const profile = await ctx.http
        .get(`${API}/business/profile`)
        .set(bearer(m.token));
      expect(profile.status).toBe(200);
    });
  });
});
