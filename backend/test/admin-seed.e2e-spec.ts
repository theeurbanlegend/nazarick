import {
  CUSTOMER_CODE,
  ERROR_CODES,
  PAGINATION,
} from '../src/common/constants';
import { ChainConfirmationJob } from '../src/modules/chain/chain-confirmation.job';
import { API, createTestApp } from './support/app';
import { resetDatabase } from './support/db';
import {
  bearer,
  createCampaign,
  earn,
  joinCustomer,
  login,
  lookup,
  registerMerchant,
  SEED_FIXTURE,
  seedAndLoginAdmin,
  seedDemoData,
  setStatus,
} from './support/fixtures';
import { expectResponseToMatchContract } from './support/openapi-validator';

describe('Admin and dev seed', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;

  const listMerchants = async (
    token: string | null,
    query: Record<string, unknown> = {},
  ) => {
    let req = ctx.http.get(`${API}/admin/merchants`).query(query);
    if (token) req = req.set(bearer(token));
    const res = await req;
    expectResponseToMatchContract(res, 'GET', '/admin/merchants');
    return res;
  };

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDatabase(ctx.dataSource);
  });
  afterAll(async () => {
    await ctx.close();
  });

  describe('GET /admin/merchants', () => {
    it('lists merchants with owner email and campaign count', async () => {
      const wambui = await registerMerchant(ctx.http, {
        business: { name: 'Wambui Hair Studio', category: 'SALON' },
      });
      await createCampaign(ctx.http, wambui.token, { name: 'Braids Club' });
      await createCampaign(ctx.http, wambui.token, { name: 'Wash Day' });
      const juma = await registerMerchant(ctx.http, {
        business: { name: 'Juma Mechanics', category: 'OTHER' },
      });
      const admin = await seedAndLoginAdmin(ctx.http);

      const res = await listMerchants(admin);
      expect(res.status).toBe(200);
      const byId = new Map<string, any>(
        res.body.items.map((m: any) => [m.id, m]),
      );
      expect(byId.get(wambui.business.id)).toMatchObject({
        ownerEmail: wambui.email,
        status: 'ACTIVE',
        campaignCount: 2,
        business: { name: 'Wambui Hair Studio' },
      });
      expect(byId.get(juma.business.id)).toMatchObject({
        ownerEmail: juma.email,
        campaignCount: 0,
      });
      expect(byId.get(wambui.business.id).business.id).toBe(wambui.business.id);
    });

    it('paginates newest first without duplicates', async () => {
      const created: string[] = [];
      for (let i = 0; i < 4; i++) {
        created.push((await registerMerchant(ctx.http)).business.id);
      }
      const admin = await seedAndLoginAdmin(ctx.http);
      const total = (await listMerchants(admin)).body.items.length;

      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const res: { status: number; body: any } = await listMerchants(admin, {
          limit: 2,
          ...(cursor ? { cursor } : {}),
        });
        expect(res.status).toBe(200);
        expect(res.body.items.length).toBeLessThanOrEqual(2);
        seen.push(...res.body.items.map((m: any) => m.id));
        cursor = res.body.nextCursor;
        pages++;
      } while (cursor);
      expect(seen).toHaveLength(total);
      expect(new Set(seen).size).toBe(total);
      expect(pages).toBe(Math.ceil(total / 2));
      for (const id of created) expect(seen).toContain(id);
      const times = (await listMerchants(admin)).body.items.map((m: any) =>
        new Date(m.createdAt).getTime(),
      );
      expect([...times].sort((a, b) => b - a)).toEqual(times);
    });

    it('rejects an oversized limit and a garbage cursor', async () => {
      await registerMerchant(ctx.http);
      const admin = await seedAndLoginAdmin(ctx.http);
      const big = await listMerchants(admin, {
        limit: PAGINATION.MAX_LIMIT + 1,
      });
      expect(big.status).toBe(400);
      expect(big.body.error.details.field).toBe('limit');
      const garbage = await listMerchants(admin, { cursor: 'bogus' });
      expect(garbage.status).toBe(400);
      expect(garbage.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
    });

    it('returns 403 for a merchant token', async () => {
      const merchant = await registerMerchant(ctx.http);
      const res = await listMerchants(merchant.token);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
    });

    it('returns 401 without a token', async () => {
      const res = await listMerchants(null);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
    });
  });

  describe('PATCH /admin/merchants/{merchantId}', () => {
    it('suspends and reactivates a merchant', async () => {
      const merchant = await registerMerchant(ctx.http);
      const admin = await seedAndLoginAdmin(ctx.http);

      const suspended = await setStatus(
        ctx.http,
        admin,
        merchant.business.id,
        'SUSPENDED',
      );
      expect(suspended.status).toBe(200);
      expect(suspended.body).toMatchObject({
        id: merchant.business.id,
        status: 'SUSPENDED',
        ownerEmail: merchant.email,
      });
      const listed = await listMerchants(admin);
      expect(
        listed.body.items.find((m: any) => m.id === merchant.business.id)
          .status,
      ).toBe('SUSPENDED');

      const active = await setStatus(
        ctx.http,
        admin,
        merchant.business.id,
        'ACTIVE',
      );
      expect(active.status).toBe(200);
      expect(active.body.status).toBe('ACTIVE');
    });

    it('returns 404 for an unknown id', async () => {
      const admin = await seedAndLoginAdmin(ctx.http);
      const res = await setStatus(
        ctx.http,
        admin,
        '0b6f3f0e-6a2f-4c53-a3a9-7a9d3a1c2b11',
        'SUSPENDED',
      );
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('returns 404 for a non-uuid id', async () => {
      const admin = await seedAndLoginAdmin(ctx.http);
      const res = await setStatus(ctx.http, admin, 'biz_missing', 'ACTIVE');
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('rejects an invalid status', async () => {
      const merchant = await registerMerchant(ctx.http);
      const admin = await seedAndLoginAdmin(ctx.http);
      const res = await ctx.http
        .patch(`${API}/admin/merchants/${merchant.business.id}`)
        .set(bearer(admin))
        .send({ status: 'BANNED' });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
    });

    it('returns 403 for a merchant token', async () => {
      const merchant = await registerMerchant(ctx.http);
      const res = await setStatus(
        ctx.http,
        merchant.token,
        merchant.business.id,
        'SUSPENDED',
      );
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
    });

    it('returns 401 without a token', async () => {
      const merchant = await registerMerchant(ctx.http);
      const res = await ctx.http
        .patch(`${API}/admin/merchants/${merchant.business.id}`)
        .send({ status: 'SUSPENDED' });
      expectResponseToMatchContract(
        res,
        'PATCH',
        '/admin/merchants/{merchantId}',
      );
      expect(res.status).toBe(401);
    });
  });

  describe('GET /admin/chain-failures', () => {
    it('returns 403 for a merchant token and 401 without one', async () => {
      const merchant = await registerMerchant(ctx.http);
      const forbidden = await ctx.http
        .get(`${API}/admin/chain-failures`)
        .set(bearer(merchant.token));
      expectResponseToMatchContract(forbidden, 'GET', '/admin/chain-failures');
      expect(forbidden.status).toBe(403);
      const anonymous = await ctx.http.get(`${API}/admin/chain-failures`);
      expectResponseToMatchContract(anonymous, 'GET', '/admin/chain-failures');
      expect(anonymous.status).toBe(401);
    });

    it('returns 400 for an invalid limit', async () => {
      const admin = await seedAndLoginAdmin(ctx.http);
      const res = await ctx.http
        .get(`${API}/admin/chain-failures`)
        .query({ limit: 0 })
        .set(bearer(admin));
      expectResponseToMatchContract(res, 'GET', '/admin/chain-failures');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
    });

    it('is empty when nothing has failed', async () => {
      const admin = await seedAndLoginAdmin(ctx.http);
      const res = await ctx.http
        .get(`${API}/admin/chain-failures`)
        .set(bearer(admin));
      expectResponseToMatchContract(res, 'GET', '/admin/chain-failures');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ items: [], nextCursor: null });
    });
  });

  describe('POST /dev/seed', () => {
    it('returns merchant credentials, join codes and customer codes', async () => {
      const res = await seedDemoData(ctx.http);
      expect(res.status).toBe(200);
      expect(res.body.merchantEmail).toBe(SEED_FIXTURE.merchant.email);
      expect(res.body.merchantPassword).toBe(SEED_FIXTURE.merchant.password);
      expect(res.body.joinCodes.length).toBeGreaterThanOrEqual(2);
      expect(res.body.customers.length).toBeGreaterThanOrEqual(3);
      for (const c of res.body.customers) {
        expect(c.customerCode).toMatch(CUSTOMER_CODE.PATTERN);
      }
    });

    it('is idempotent and yields the same codes', async () => {
      const first = await seedDemoData(ctx.http);
      const second = await seedDemoData(ctx.http);
      expect(second.status).toBe(200);
      expect(second.body).toEqual(first.body);
    });

    it('creates a merchant that can log in and an admin that can list it', async () => {
      const seeded = (await seedDemoData(ctx.http)).body;
      const token = await login(
        ctx.http,
        seeded.merchantEmail,
        seeded.merchantPassword,
      );
      const me = await ctx.http.get(`${API}/auth/me`).set(bearer(token));
      expectResponseToMatchContract(me, 'GET', '/auth/me');
      expect(me.status).toBe(200);

      const admin = await login(
        ctx.http,
        SEED_FIXTURE.admin.email,
        SEED_FIXTURE.admin.password,
      );
      const merchants = await listMerchants(admin);
      expect(
        merchants.body.items.some(
          (m: any) => m.ownerEmail === seeded.merchantEmail,
        ),
      ).toBe(true);
    });

    it('seeds PER_VISIT and PER_AMOUNT campaigns reachable by join code', async () => {
      const seeded = (await seedDemoData(ctx.http)).body;
      const token = await login(
        ctx.http,
        seeded.merchantEmail,
        seeded.merchantPassword,
      );
      const res = await ctx.http.get(`${API}/campaigns`).set(bearer(token));
      expectResponseToMatchContract(res, 'GET', '/campaigns');
      expect(res.status).toBe(200);
      const rules = res.body.items.map((c: any) => c.earningRule.type);
      expect(rules).toContain('PER_VISIT');
      expect(rules).toContain('PER_AMOUNT');
      expect(res.body.items.map((c: any) => c.joinCode).sort()).toEqual(
        [...seeded.joinCodes].sort(),
      );
      expect(res.body.items.some((c: any) => c.status === 'ACTIVE')).toBe(true);
    });

    it('returns customer codes that resolve via lookup', async () => {
      const seeded = (await seedDemoData(ctx.http)).body;
      const token = await login(
        ctx.http,
        seeded.merchantEmail,
        seeded.merchantPassword,
      );
      for (const customer of seeded.customers) {
        const res = await lookup(ctx.http, token, customer.customerCode);
        expect(res.status).toBe(200);
        expect(res.body.customer.displayName).toBe(customer.displayName);
        expect(res.body.customer.customerCode).toBe(customer.customerCode);
      }
    });

    it('leaves a customer one earn away from a reward', async () => {
      const seeded = (await seedDemoData(ctx.http)).body;
      const token = await login(
        ctx.http,
        seeded.merchantEmail,
        seeded.merchantPassword,
      );
      let near = 0;
      for (const customer of seeded.customers) {
        const res = await lookup(ctx.http, token, customer.customerCode);
        for (const { membership, campaign } of res.body.memberships) {
          const { spendable, pending } = membership.balance;
          const threshold = campaign.rewardThreshold;
          if (
            spendable === threshold - 1 ||
            spendable + pending === threshold
          ) {
            near++;
          }
        }
      }
      expect(near).toBeGreaterThanOrEqual(1);
    });

    it('anchors seeded pending events so the job can confirm them', async () => {
      const seeded = (await seedDemoData(ctx.http)).body;
      const token = await login(
        ctx.http,
        seeded.merchantEmail,
        seeded.merchantPassword,
      );
      const before = await ctx.http
        .get(`${API}/merchant/overview`)
        .set(bearer(token));
      expectResponseToMatchContract(before, 'GET', '/merchant/overview');
      expect(before.body.chain.pending).toBeGreaterThanOrEqual(1);
      expect(before.body.recentEvents.length).toBeGreaterThan(0);

      await ctx.app.get(ChainConfirmationJob).runOnce();
      const after = await ctx.http
        .get(`${API}/merchant/overview`)
        .set(bearer(token));
      expect(after.body.chain.pending).toBe(0);
      expect(after.body.chain.confirmed).toBe(
        before.body.chain.confirmed + before.body.chain.pending,
      );
    });

    it('lets the seeded merchant earn for a seeded customer', async () => {
      const seeded = (await seedDemoData(ctx.http)).body;
      const token = await login(
        ctx.http,
        seeded.merchantEmail,
        seeded.merchantPassword,
      );
      const customer = seeded.customers[0];
      const found = await lookup(ctx.http, token, customer.customerCode);
      const active = found.body.memberships.find(
        (m: any) => m.campaign.status === 'ACTIVE',
      );
      const res = await earn(ctx.http, token, active.membership.id, {
        purchaseAmountKes: 500,
      });
      expect(res.status).toBe(201);
    });

    it('does not disturb merchants that registered themselves', async () => {
      const own = await registerMerchant(ctx.http);
      const campaign = await createCampaign(ctx.http, own.token);
      const member = await joinCustomer(ctx.http, campaign.joinCode, 'Zawadi');
      await seedDemoData(ctx.http);
      const found = await lookup(
        ctx.http,
        own.token,
        member.customer.customerCode,
      );
      expect(found.status).toBe(200);
      expect(found.body.memberships).toHaveLength(1);
    });
  });
});
