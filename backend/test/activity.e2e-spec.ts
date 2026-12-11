import {
  CUSTOMER_RECENT_EVENTS_LIMIT,
  CUSTOMER_TOKEN_HEADER,
  ERROR_CODES,
  OVERVIEW_RECENT_EVENTS_LIMIT,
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
  listEvents,
  redeem,
  registerMerchant,
} from './support/fixtures';
import { expectResponseToMatchContract } from './support/openapi-validator';

describe('Activity, overview and customer views', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let merchant: Awaited<ReturnType<typeof registerMerchant>>;

  const runJob = () => ctx.app.get(ChainConfirmationJob).runOnce();

  const overview = async (token: string, campaignId?: string) => {
    const res = await ctx.http
      .get(`${API}/merchant/overview`)
      .query(campaignId ? { campaignId } : {})
      .set(bearer(token));
    expectResponseToMatchContract(res, 'GET', '/merchant/overview');
    return res;
  };

  const customersPage = async (
    token: string | null,
    query: Record<string, unknown> = {},
  ) => {
    let req = ctx.http.get(`${API}/merchant/customers`).query(query);
    if (token) req = req.set(bearer(token));
    const res = await req;
    expectResponseToMatchContract(res, 'GET', '/merchant/customers');
    return res;
  };

  const customerMe = async (token: string | null) => {
    let req = ctx.http.get(`${API}/customer/me`);
    if (token) req = req.set(CUSTOMER_TOKEN_HEADER, token);
    const res = await req;
    expectResponseToMatchContract(res, 'GET', '/customer/me');
    return res;
  };

  const earnMany = async (membershipId: string, count: number) => {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const res = await earn(ctx.http, merchant.token, membershipId);
      expect(res.status).toBe(201);
      ids.push(res.body.event.id);
    }
    return ids;
  };

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDatabase(ctx.dataSource);
    merchant = await registerMerchant(ctx.http);
  });
  afterAll(async () => {
    await ctx.close();
  });

  describe('GET /loyalty/events', () => {
    let visits: Record<string, any>;
    let spend: Record<string, any>;
    let wanjiku: Record<string, any>;
    let mwangi: Record<string, any>;
    let created: string[];

    beforeEach(async () => {
      visits = await createCampaign(ctx.http, merchant.token, {
        name: 'Chai Club',
        rewardThreshold: 3,
      });
      spend = await createCampaign(ctx.http, merchant.token, {
        name: 'Mandazi Spend',
        earningRule: { type: 'PER_AMOUNT', value: 50 },
      });
      wanjiku = await joinCustomer(ctx.http, visits.joinCode, 'Wanjiku');
      mwangi = await joinCustomer(ctx.http, spend.joinCode, 'Mwangi');
      created = [];
      created.push(...(await earnMany(wanjiku.membership.id, 2)));
      const amount = await earn(
        ctx.http,
        merchant.token,
        mwangi.membership.id,
        {
          purchaseAmountKes: 200,
        },
      );
      created.push(amount.body.event.id);
      created.push(...(await earnMany(wanjiku.membership.id, 2)));
      await runJob();
      const redeemed = await redeem(
        ctx.http,
        merchant.token,
        wanjiku.membership.id,
      );
      created.push(redeemed.body.event.id);
    });

    it('lists newest first', async () => {
      const res = await listEvents(ctx.http, merchant.token);
      expect(res.status).toBe(200);
      expect(res.body.items.map((e: any) => e.id)).toEqual(
        [...created].reverse(),
      );
      expect(res.body.nextCursor).toBeNull();
      expect(res.body.items[0].type).toBe('REDEEM');
      expect(res.body.items[0].pointsDelta).toBe(-3);
    });

    it('walks every event with limit=2 without duplicates', async () => {
      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const res: { status: number; body: any } = await listEvents(
          ctx.http,
          merchant.token,
          { limit: 2, ...(cursor ? { cursor } : {}) },
        );
        expect(res.status).toBe(200);
        expect(res.body.items.length).toBeLessThanOrEqual(2);
        seen.push(...res.body.items.map((e: any) => e.id));
        cursor = res.body.nextCursor;
        pages++;
      } while (cursor);
      expect(pages).toBe(Math.ceil(created.length / 2));
      expect(new Set(seen).size).toBe(seen.length);
      expect(seen).toEqual([...created].reverse());
    });

    it('filters by campaignId', async () => {
      const res = await listEvents(ctx.http, merchant.token, {
        campaignId: spend.id,
      });
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].campaignId).toBe(spend.id);
      expect(res.body.items[0].pointsDelta).toBe(4);
      expect(res.body.items[0].customerDisplayName).toBe('Mwangi');
    });

    it('filters by membershipId', async () => {
      const res = await listEvents(ctx.http, merchant.token, {
        membershipId: wanjiku.membership.id,
      });
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(created.length - 1);
      expect(
        res.body.items.every(
          (e: any) => e.membershipId === wanjiku.membership.id,
        ),
      ).toBe(true);
    });

    it('accepts the maximum limit', async () => {
      const res = await listEvents(ctx.http, merchant.token, {
        limit: PAGINATION.MAX_LIMIT,
      });
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(created.length);
    });

    it.each([
      [
        'a limit above the maximum',
        { limit: PAGINATION.MAX_LIMIT + 1 },
        'limit',
      ],
      ['a zero limit', { limit: 0 }, 'limit'],
      ['a non-numeric limit', { limit: 'ten' }, 'limit'],
      ['a garbage cursor', { cursor: 'not-a-real-cursor' }, 'cursor'],
      ['a non-uuid campaignId', { campaignId: 'cmp_1' }, 'campaignId'],
      ['a non-uuid membershipId', { membershipId: 'mem_1' }, 'membershipId'],
    ])('returns 400 VALIDATION_FAILED for %s', async (_label, query, field) => {
      const res = await listEvents(ctx.http, merchant.token, query);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
      expect(res.body.error.details.field).toBe(field);
    });

    it("never includes another merchant's events", async () => {
      const other = await registerMerchant(ctx.http);
      const res = await listEvents(ctx.http, other.token);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ items: [], nextCursor: null });
    });

    it('returns 401 without auth', async () => {
      const res = await listEvents(ctx.http, null);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
    });
  });

  describe('GET /merchant/overview', () => {
    let visits: Record<string, any>;
    let spend: Record<string, any>;

    beforeEach(async () => {
      visits = await createCampaign(ctx.http, merchant.token, {
        name: 'Chai Club',
        rewardThreshold: 3,
      });
      spend = await createCampaign(ctx.http, merchant.token, {
        name: 'Mandazi Spend',
        earningRule: { type: 'PER_AMOUNT', value: 100 },
        rewardThreshold: 5,
      });
      await createCampaign(ctx.http, merchant.token, {
        name: 'Holiday Special',
        status: 'DRAFT',
      });
    });

    it('is all zeros for a merchant with no activity', async () => {
      const res = await overview(merchant.token);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        customerCount: 0,
        pointsIssued: 0,
        pointsRedeemed: 0,
        pointsOutstanding: 0,
        rewardsRedeemed: 0,
        activeCampaigns: 2,
        chain: { pending: 0, failed: 0, confirmed: 0 },
        recentEvents: [],
      });
    });

    describe('with activity', () => {
      beforeEach(async () => {
        const otieno = await joinCustomer(ctx.http, visits.joinCode, 'Otieno');
        const akinyi = await joinCustomer(ctx.http, visits.joinCode, 'Akinyi');
        await earnMany(otieno.membership.id, 3);
        await earnMany(akinyi.membership.id, 1);
        await runJob();
        const redeemed = await redeem(
          ctx.http,
          merchant.token,
          otieno.membership.id,
        );
        expect(redeemed.status).toBe(201);
        await joinCustomer(ctx.http, spend.joinCode, 'Kamau');
      });

      it('reports counts that match the recorded activity', async () => {
        const res = await overview(merchant.token);
        expect(res.status).toBe(200);
        expect(res.body.customerCount).toBe(3);
        expect(res.body.pointsIssued).toBe(4);
        expect(res.body.pointsRedeemed).toBe(3);
        expect(res.body.pointsOutstanding).toBe(1);
        expect(res.body.rewardsRedeemed).toBe(1);
        expect(res.body.activeCampaigns).toBe(2);
        expect(res.body.chain).toEqual({ pending: 1, failed: 0, confirmed: 4 });
        expect(res.body.recentEvents).toHaveLength(5);
        expect(res.body.recentEvents[0].type).toBe('REDEEM');
      });
    });

    it('scopes every metric with campaignId', async () => {
      const otieno = await joinCustomer(ctx.http, visits.joinCode, 'Otieno');
      const kamau = await joinCustomer(ctx.http, spend.joinCode, 'Kamau');
      await earnMany(otieno.membership.id, 3);
      const paid = await earn(ctx.http, merchant.token, kamau.membership.id, {
        purchaseAmountKes: 450,
      });
      expect(paid.body.event.pointsDelta).toBe(4);
      await runJob();
      await redeem(ctx.http, merchant.token, otieno.membership.id);

      const all = await overview(merchant.token);
      expect(all.body.customerCount).toBe(2);
      expect(all.body.pointsIssued).toBe(7);
      expect(all.body.pointsRedeemed).toBe(3);
      expect(all.body.pointsOutstanding).toBe(4);

      const visitsOnly = await overview(merchant.token, visits.id);
      expect(visitsOnly.body).toMatchObject({
        customerCount: 1,
        pointsIssued: 3,
        pointsRedeemed: 3,
        pointsOutstanding: 0,
        rewardsRedeemed: 1,
        activeCampaigns: 1,
        chain: { pending: 1, failed: 0, confirmed: 3 },
      });
      expect(
        visitsOnly.body.recentEvents.every(
          (e: any) => e.campaignId === visits.id,
        ),
      ).toBe(true);

      const spendOnly = await overview(merchant.token, spend.id);
      expect(spendOnly.body).toMatchObject({
        customerCount: 1,
        pointsIssued: 4,
        pointsRedeemed: 0,
        pointsOutstanding: 4,
        rewardsRedeemed: 0,
        activeCampaigns: 1,
        chain: { pending: 0, failed: 0, confirmed: 1 },
      });
      expect(spendOnly.body.recentEvents).toHaveLength(1);
    });

    it('caps recentEvents at the overview limit, newest first', async () => {
      const wambui = await joinCustomer(ctx.http, visits.joinCode, 'Wambui');
      const ids = await earnMany(
        wambui.membership.id,
        OVERVIEW_RECENT_EVENTS_LIMIT + 2,
      );
      const res = await overview(merchant.token);
      expect(res.body.recentEvents).toHaveLength(OVERVIEW_RECENT_EVENTS_LIMIT);
      expect(res.body.recentEvents.map((e: any) => e.id)).toEqual(
        [...ids].reverse().slice(0, OVERVIEW_RECENT_EVENTS_LIMIT),
      );
      expect(res.body.pointsIssued).toBe(OVERVIEW_RECENT_EVENTS_LIMIT + 2);
    });

    it("shows nothing of another merchant's campaign", async () => {
      const other = await registerMerchant(ctx.http);
      const theirs = await createCampaign(ctx.http, other.token);
      const stranger = await joinCustomer(
        ctx.http,
        theirs.joinCode,
        'Nyambura',
      );
      await earn(ctx.http, other.token, stranger.membership.id);

      const res = await overview(merchant.token, theirs.id);
      expect(res.status).toBe(200);
      expect(res.body.customerCount).toBe(0);
      expect(res.body.pointsIssued).toBe(0);
      expect(res.body.recentEvents).toEqual([]);
    });

    it('returns 401 without auth', async () => {
      const res = await ctx.http.get(`${API}/merchant/overview`);
      expectResponseToMatchContract(res, 'GET', '/merchant/overview');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /merchant/customers', () => {
    let visits: Record<string, any>;
    let spend: Record<string, any>;
    let members: Record<string, any>[];

    beforeEach(async () => {
      visits = await createCampaign(ctx.http, merchant.token, {
        name: 'Chai Club',
        rewardThreshold: 3,
      });
      spend = await createCampaign(ctx.http, merchant.token, {
        name: 'Mandazi Spend',
        earningRule: { type: 'PER_AMOUNT', value: 100 },
      });
      members = [
        await joinCustomer(ctx.http, visits.joinCode, 'Atieno'),
        await joinCustomer(ctx.http, visits.joinCode, 'Barasa'),
        await joinCustomer(ctx.http, spend.joinCode, 'Cherono'),
      ];
    });

    it('lists enrolled customers with null lastActivityAt before any event', async () => {
      const res = await customersPage(merchant.token);
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(3);
      expect(res.body.nextCursor).toBeNull();
      for (const item of res.body.items) {
        expect(item.lastActivityAt).toBeNull();
        expect(item.membership.balance).toEqual({
          total: 0,
          pending: 0,
          spendable: 0,
        });
      }
      const atieno = res.body.items.find(
        (i: any) => i.customer.displayName === 'Atieno',
      );
      expect(atieno.customer.id).toBe(members[0].customer.id);
      expect(atieno.membership.id).toBe(members[0].membership.id);
      expect(atieno.campaign).toMatchObject({
        id: visits.id,
        name: 'Chai Club',
        status: 'ACTIVE',
        rewardThreshold: 3,
        rewardDescription: visits.rewardDescription,
      });
    });

    it('reports lastActivityAt and balances after activity', async () => {
      const first = await earn(
        ctx.http,
        merchant.token,
        members[0].membership.id,
      );
      await runJob();
      const second = await earn(
        ctx.http,
        merchant.token,
        members[0].membership.id,
      );
      const res = await customersPage(merchant.token, {
        campaignId: visits.id,
      });
      const atieno = res.body.items.find(
        (i: any) => i.customer.id === members[0].customer.id,
      );
      expect(atieno.membership.balance).toEqual({
        total: 2,
        pending: 1,
        spendable: 1,
      });
      expect(new Date(atieno.lastActivityAt).getTime()).toBeGreaterThanOrEqual(
        new Date(first.body.event.createdAt).getTime(),
      );
      expect(new Date(atieno.lastActivityAt).getTime()).toBe(
        new Date(second.body.event.createdAt).getTime(),
      );
      const barasa = res.body.items.find(
        (i: any) => i.customer.id === members[1].customer.id,
      );
      expect(barasa.lastActivityAt).toBeNull();
    });

    it('filters by campaignId', async () => {
      const res = await customersPage(merchant.token, {
        campaignId: spend.id,
      });
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].customer.displayName).toBe('Cherono');
      expect(res.body.items[0].campaign.id).toBe(spend.id);
    });

    it('paginates without duplicates', async () => {
      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const res: { status: number; body: any } = await customersPage(
          merchant.token,
          { limit: 2, ...(cursor ? { cursor } : {}) },
        );
        expect(res.status).toBe(200);
        seen.push(...res.body.items.map((i: any) => i.membership.id));
        cursor = res.body.nextCursor;
        pages++;
      } while (cursor);
      expect(pages).toBe(2);
      expect(new Set(seen)).toEqual(
        new Set(members.map((m) => m.membership.id)),
      );
      expect(seen).toHaveLength(3);
    });

    it('rejects an oversized limit, a garbage cursor and a non-uuid campaignId', async () => {
      for (const [query, field] of [
        [{ limit: PAGINATION.MAX_LIMIT + 1 }, 'limit'],
        [{ cursor: 'zzz' }, 'cursor'],
        [{ campaignId: 'not-a-campaign' }, 'campaignId'],
      ] as const) {
        const res = await customersPage(merchant.token, query);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
        expect(res.body.error.details.field).toBe(field);
      }
    });

    it("hides another merchant's customers", async () => {
      const other = await registerMerchant(ctx.http);
      const res = await customersPage(other.token);
      expect(res.status).toBe(200);
      expect(res.body.items).toEqual([]);
    });

    it('returns 401 without auth', async () => {
      const res = await customersPage(null);
      expect(res.status).toBe(401);
    });
  });

  describe('GET /customer/me', () => {
    let campaign: Record<string, any>;
    let member: Record<string, any>;

    beforeEach(async () => {
      campaign = await createCampaign(ctx.http, merchant.token, {
        rewardThreshold: 4,
      });
      member = await joinCustomer(ctx.http, campaign.joinCode, 'Njoki');
    });

    it('reflects confirmed versus pending points and reward progress', async () => {
      const fresh = await customerMe(member.customerToken);
      expect(fresh.status).toBe(200);
      expect(fresh.body.recentEvents).toEqual([]);
      expect(fresh.body.memberships[0].membership.progress).toEqual({
        current: 0,
        threshold: 4,
        percent: 0,
        rewardsAvailable: 0,
      });

      await earnMany(member.membership.id, 2);
      let res = await customerMe(member.customerToken);
      expect(res.body.memberships[0].membership.balance).toEqual({
        total: 2,
        pending: 2,
        spendable: 0,
      });
      expect(res.body.memberships[0].membership.progress.current).toBe(0);

      await runJob();
      res = await customerMe(member.customerToken);
      expect(res.body.memberships[0].membership.balance).toEqual({
        total: 2,
        pending: 0,
        spendable: 2,
      });
      expect(res.body.memberships[0].membership.progress).toEqual({
        current: 2,
        threshold: 4,
        percent: 50,
        rewardsAvailable: 0,
      });

      await earnMany(member.membership.id, 2);
      await runJob();
      await earnMany(member.membership.id, 1);
      res = await customerMe(member.customerToken);
      expect(res.body.memberships[0].membership.balance).toEqual({
        total: 5,
        pending: 1,
        spendable: 4,
      });
      expect(res.body.memberships[0].membership.progress).toEqual({
        current: 4,
        threshold: 4,
        percent: 100,
        rewardsAvailable: 1,
      });
      expect(res.body.memberships[0].campaign.joinCode).toBe(campaign.joinCode);
    });

    it('caps percent at 100 when several rewards are available', async () => {
      await earnMany(member.membership.id, 9);
      await runJob();
      const res = await customerMe(member.customerToken);
      const { progress } = res.body.memberships[0].membership;
      expect(progress.rewardsAvailable).toBe(2);
      expect(progress.percent).toBe(100);
      expect(progress.current).toBe(4);
    });

    it('returns recent events newest first, capped at the limit', async () => {
      const ids = await earnMany(
        member.membership.id,
        CUSTOMER_RECENT_EVENTS_LIMIT + 2,
      );
      const res = await customerMe(member.customerToken);
      expect(res.body.recentEvents).toHaveLength(CUSTOMER_RECENT_EVENTS_LIMIT);
      expect(res.body.recentEvents.map((e: any) => e.id)).toEqual(
        [...ids].reverse().slice(0, CUSTOMER_RECENT_EVENTS_LIMIT),
      );
    });

    it('includes redemptions as negative events', async () => {
      await earnMany(member.membership.id, 4);
      await runJob();
      await redeem(ctx.http, merchant.token, member.membership.id);
      const res = await customerMe(member.customerToken);
      expect(res.body.recentEvents[0].type).toBe('REDEEM');
      expect(res.body.recentEvents[0].pointsDelta).toBe(-4);
      expect(res.body.memberships[0].membership.balance.spendable).toBe(0);
    });

    it('returns 401 without or with a bad token', async () => {
      expect((await customerMe(null)).status).toBe(401);
      expect((await customerMe('not-a-token')).status).toBe(401);
    });
  });
});
