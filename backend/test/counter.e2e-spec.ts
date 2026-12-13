import { randomUUID } from 'crypto';
import {
  CUSTOMER_TOKEN_HEADER,
  ERROR_CODES,
  QR_PAYLOAD_PREFIX,
} from '../src/common/constants';
import { API, createTestApp } from './support/app';
import { batchAndConfirm } from './support/checkpoints';
import { resetDatabase } from './support/db';
import {
  bearer,
  createCampaign,
  earn,
  getEvent,
  joinCustomer,
  kenyanPhone,
  listEvents,
  lookup,
  redeem,
  registerMerchant,
  seedAndLoginAdmin,
  setStatus,
} from './support/fixtures';
import { expectResponseToMatchContract } from './support/openapi-validator';

describe('Counter operations', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let merchant: Awaited<ReturnType<typeof registerMerchant>>;
  let campaign: Record<string, any>;
  let member: Record<string, any>;
  let memberPhone: string;

  const runJob = () => batchAndConfirm(ctx.app);

  const earnVisits = async (
    count: number,
    membershipId = member.membership.id,
  ) => {
    for (let i = 0; i < count; i++) {
      const res = await earn(ctx.http, merchant.token, membershipId);
      expect(res.status).toBe(201);
    }
  };

  const pause = (token: string, id: string) =>
    ctx.http
      .patch(`${API}/campaigns/${id}`)
      .set(bearer(token))
      .send({ status: 'PAUSED' });

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDatabase(ctx.dataSource);
    merchant = await registerMerchant(ctx.http);
    campaign = await createCampaign(ctx.http, merchant.token, {
      rewardThreshold: 3,
    });
    memberPhone = kenyanPhone();
    member = await joinCustomer(
      ctx.http,
      campaign.joinCode,
      'Wanjiku',
      memberPhone,
    );
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });
  afterAll(async () => {
    await ctx.close();
  });

  describe('GET /customers/lookup', () => {
    it('finds a customer by code', async () => {
      const res = await lookup(
        ctx.http,
        merchant.token,
        member.customer.customerCode,
      );
      expect(res.status).toBe(200);
      expect(res.body.customer.id).toBe(member.customer.id);
      expect(res.body.memberships).toHaveLength(1);
      expect(res.body.memberships[0].membership.id).toBe(member.membership.id);
      expect(res.body.memberships[0].campaign.id).toBe(campaign.id);
    });

    it('is case-insensitive', async () => {
      const res = await lookup(
        ctx.http,
        merchant.token,
        member.customer.customerCode.toLowerCase(),
      );
      expect(res.status).toBe(200);
      expect(res.body.customer.id).toBe(member.customer.id);
    });

    it('accepts the full QR payload', async () => {
      const res = await lookup(
        ctx.http,
        merchant.token,
        `${QR_PAYLOAD_PREFIX}${member.customer.customerCode}`,
      );
      expect(res.status).toBe(200);
      expect(res.body.customer.id).toBe(member.customer.id);
      expect(member.customer.qrPayload).toBe(
        `${QR_PAYLOAD_PREFIX}${member.customer.customerCode}`,
      );
    });

    it('returns only the caller campaigns memberships', async () => {
      const other = await registerMerchant(ctx.http, {
        business: { name: 'Baraka Salon', category: 'SALON' },
      });
      const otherCampaign = await createCampaign(ctx.http, other.token, {
        name: 'Baraka Loyalty',
      });
      const second = await joinCustomer(
        ctx.http,
        otherCampaign.joinCode,
        'Wanjiku',
        memberPhone,
      );
      expect(second.customer.id).toBe(member.customer.id);

      const mine = await lookup(
        ctx.http,
        merchant.token,
        member.customer.customerCode,
      );
      expect(mine.status).toBe(200);
      expect(mine.body.memberships.map((m: any) => m.campaign.id)).toEqual([
        campaign.id,
      ]);
      const theirs = await lookup(
        ctx.http,
        other.token,
        member.customer.customerCode,
      );
      expect(theirs.body.memberships.map((m: any) => m.campaign.id)).toEqual([
        otherCampaign.id,
      ]);
    });

    it('returns empty memberships for a known customer with no membership here', async () => {
      const other = await registerMerchant(ctx.http);
      const res = await lookup(
        ctx.http,
        other.token,
        member.customer.customerCode,
      );
      expect(res.status).toBe(200);
      expect(res.body.customer.id).toBe(member.customer.id);
      expect(res.body.memberships).toEqual([]);
    });

    it('returns 400 without a code', async () => {
      for (const code of [undefined, '']) {
        const res = await lookup(ctx.http, merchant.token, code);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
        expect(res.body.error.details.field).toBe('code');
      }
    });

    it('returns 404 for an unknown code', async () => {
      const res = await lookup(ctx.http, merchant.token, 'JP-ZZZZ');
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('returns 401 without auth', async () => {
      const res = await lookup(ctx.http, null, member.customer.customerCode);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
    });
  });

  describe('POST /loyalty/earn', () => {
    it('awards the rule value for PER_VISIT', async () => {
      const perVisit = await createCampaign(ctx.http, merchant.token, {
        name: 'Double Chai Points',
        earningRule: { type: 'PER_VISIT', value: 2 },
      });
      const m = await joinCustomer(ctx.http, perVisit.joinCode, 'Mwangi');
      const res = await earn(ctx.http, merchant.token, m.membership.id);
      expect(res.status).toBe(201);
      expect(res.body.event.type).toBe('EARN');
      expect(res.body.event.pointsDelta).toBe(2);
    });

    it('ignores purchaseAmountKes for PER_VISIT', async () => {
      const res = await earn(ctx.http, merchant.token, member.membership.id, {
        purchaseAmountKes: 900,
      });
      expect(res.status).toBe(201);
      expect(res.body.event.pointsDelta).toBe(1);
    });

    describe('PER_AMOUNT', () => {
      let membershipId: string;
      beforeEach(async () => {
        const perAmount = await createCampaign(ctx.http, merchant.token, {
          name: 'Spend and Earn',
          earningRule: { type: 'PER_AMOUNT', value: 100 },
        });
        membershipId = (
          await joinCustomer(ctx.http, perAmount.joinCode, 'Kipchoge')
        ).membership.id;
      });

      it('awards floor(amount / value)', async () => {
        const res = await earn(ctx.http, merchant.token, membershipId, {
          purchaseAmountKes: 450,
          purchaseReference: 'QFH7K2LM9P',
        });
        expect(res.status).toBe(201);
        expect(res.body.event.pointsDelta).toBe(4);
        expect(res.body.event.purchaseReference).toBe('QFH7K2LM9P');
      });

      it('rejects a missing purchaseAmountKes', async () => {
        const res = await earn(ctx.http, merchant.token, membershipId);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
        expect(res.body.error.details.field).toBe('purchaseAmountKes');
      });

      it('rejects an amount below the value', async () => {
        const res = await earn(ctx.http, merchant.token, membershipId, {
          purchaseAmountKes: 99,
        });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
        expect(res.body.error.details.field).toBe('purchaseAmountKes');
      });
    });

    it('rejects a points field in the body', async () => {
      const res = await earn(ctx.http, merchant.token, member.membership.id, {
        points: 500,
      });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
    });

    it('queues the event for the next checkpoint with the points pending', async () => {
      const res = await earn(ctx.http, merchant.token, member.membership.id);
      expect(res.status).toBe(201);
      const { chainTx } = res.body.event;
      expect(chainTx.status).toBe('NOT_SUBMITTED');
      expect(chainTx.txHash).toBeNull();
      expect(chainTx.explorerUrl).toBeNull();
      expect(chainTx.submittedAt).toBeNull();
      expect(chainTx.confirmedAt).toBeNull();
      expect(chainTx.errorCode).toBeNull();
      expect(res.body.event.customerDisplayName).toBe('Wanjiku');
      expect(res.body.event.actorUserId).toBe(merchant.user.id);
      expect(res.body.membership.id).toBe(member.membership.id);
      expect(res.body.membership.balance).toEqual({
        total: 1,
        pending: 1,
        spendable: 0,
      });
    });

    it('moves points to spendable once the chain tx is confirmed', async () => {
      const res = await earn(ctx.http, merchant.token, member.membership.id);
      await runJob();

      const event = await getEvent(
        ctx.http,
        res.body.event.id,
        bearer(merchant.token),
      );
      expect(event.status).toBe(200);
      expect(event.body.chainTx.status).toBe('CONFIRMED');
      expect(event.body.chainTx.confirmedAt).toEqual(expect.any(String));
      expect(event.body.chainTx.txHash).toMatch(/^[0-9a-f]{64}$/);
      expect(event.body.chainTx.explorerUrl).toContain(
        event.body.chainTx.txHash,
      );

      const found = await lookup(
        ctx.http,
        merchant.token,
        member.customer.customerCode,
      );
      expect(found.body.memberships[0].membership.balance).toEqual({
        total: 1,
        pending: 0,
        spendable: 1,
      });
    });

    it('replays an identical request with 200 and no second award', async () => {
      const key = randomUUID();
      const first = await earn(
        ctx.http,
        merchant.token,
        member.membership.id,
        {},
        key,
      );
      const replay = await earn(
        ctx.http,
        merchant.token,
        member.membership.id,
        {},
        key,
      );
      expect(first.status).toBe(201);
      expect(replay.status).toBe(200);
      expect(replay.body).toEqual(first.body);

      const found = await lookup(
        ctx.http,
        merchant.token,
        member.customer.customerCode,
      );
      expect(found.body.memberships[0].membership.balance.total).toBe(1);
      const events = await listEvents(ctx.http, merchant.token);
      expect(events.body.items).toHaveLength(1);
    });

    it('returns 409 IDEMPOTENCY_CONFLICT for the same key with a different body', async () => {
      const key = randomUUID();
      await earn(ctx.http, merchant.token, member.membership.id, {}, key);
      const res = await earn(
        ctx.http,
        merchant.token,
        member.membership.id,
        { purchaseReference: 'different-receipt' },
        key,
      );
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe(ERROR_CODES.IDEMPOTENCY_CONFLICT);
    });

    it('requires an idempotency key', async () => {
      const res = await earn(
        ctx.http,
        merchant.token,
        member.membership.id,
        {},
        null,
      );
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
    });

    it('returns 401 without auth', async () => {
      const res = await earn(ctx.http, null, member.membership.id);
      expect(res.status).toBe(401);
    });

    it('returns 409 CAMPAIGN_PAUSED for a paused campaign', async () => {
      const paused = await pause(merchant.token, campaign.id);
      expect(paused.status).toBe(200);
      const res = await earn(ctx.http, merchant.token, member.membership.id);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe(ERROR_CODES.CAMPAIGN_PAUSED);
    });

    it("returns 404 for another merchant's membership", async () => {
      const other = await registerMerchant(ctx.http);
      const res = await earn(ctx.http, other.token, member.membership.id);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('returns 404 for a non-uuid membershipId', async () => {
      const res = await earn(ctx.http, merchant.token, 'mem_not-a-uuid');
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('returns 403 MERCHANT_SUSPENDED while suspended and works again after reactivation', async () => {
      const admin = await seedAndLoginAdmin(ctx.http);
      const suspended = await setStatus(
        ctx.http,
        admin,
        merchant.business.id,
        'SUSPENDED',
      );
      expect(suspended.status).toBe(200);
      expect(suspended.body.status).toBe('SUSPENDED');

      const blocked = await earn(
        ctx.http,
        merchant.token,
        member.membership.id,
      );
      expect(blocked.status).toBe(403);
      expect(blocked.body.error.code).toBe(ERROR_CODES.MERCHANT_SUSPENDED);

      const reactivated = await setStatus(
        ctx.http,
        admin,
        merchant.business.id,
        'ACTIVE',
      );
      expect(reactivated.body.status).toBe('ACTIVE');
      const res = await earn(ctx.http, merchant.token, member.membership.id);
      expect(res.status).toBe(201);
    });
  });

  describe('POST /loyalty/redeem', () => {
    it('deducts the threshold immediately and records the redemption', async () => {
      await earnVisits(3);
      await runJob();

      const res = await redeem(ctx.http, merchant.token, member.membership.id);
      expect(res.status).toBe(201);
      expect(res.body.event.type).toBe('REDEEM');
      expect(res.body.event.pointsDelta).toBe(-3);
      expect(res.body.event.chainTx.status).toBe('NOT_SUBMITTED');
      expect(res.body.membership.balance).toEqual({
        total: 0,
        pending: 0,
        spendable: 0,
      });
      expect(res.body.redemption).toMatchObject({
        membershipId: member.membership.id,
        campaignId: campaign.id,
        eventId: res.body.event.id,
        rewardDescriptionSnapshot: campaign.rewardDescription,
        redeemedBy: merchant.user.id,
      });
    });

    it('answers POINTS_CONFIRMING when only pending points would cover it', async () => {
      await earnVisits(3);
      const res = await redeem(ctx.http, merchant.token, member.membership.id);
      expectResponseToMatchContract(res, 'POST', '/loyalty/redeem');
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe(ERROR_CODES.POINTS_CONFIRMING);
      expect(res.body.error.details).toEqual({
        spendable: 0,
        pending: 3,
        required: 3,
        retryAfterSeconds: expect.any(Number),
      });
    });

    it('reports partial spendable points in the 409 details', async () => {
      await earnVisits(2);
      await runJob();
      await earnVisits(1);
      const res = await redeem(ctx.http, merchant.token, member.membership.id);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe(ERROR_CODES.POINTS_CONFIRMING);
      expect(res.body.error.details).toMatchObject({
        spendable: 2,
        pending: 1,
        required: 3,
      });
    });

    it('rejects a second redeem once the points are used', async () => {
      await earnVisits(3);
      await runJob();
      const first = await redeem(
        ctx.http,
        merchant.token,
        member.membership.id,
      );
      expect(first.status).toBe(201);
      const second = await redeem(
        ctx.http,
        merchant.token,
        member.membership.id,
      );
      expect(second.status).toBe(409);
      expect(second.body.error.code).toBe(ERROR_CODES.INSUFFICIENT_POINTS);
      expect(second.body.error.details).toEqual({
        spendable: 0,
        pending: 0,
        required: 3,
      });
    });

    it('replays the first key with 200 and no second deduction', async () => {
      await earnVisits(6);
      await runJob();
      const key = randomUUID();
      const first = await redeem(
        ctx.http,
        merchant.token,
        member.membership.id,
        {},
        key,
      );
      const replay = await redeem(
        ctx.http,
        merchant.token,
        member.membership.id,
        {},
        key,
      );
      expect(first.status).toBe(201);
      expect(replay.status).toBe(200);
      expect(replay.body).toEqual(first.body);

      const found = await lookup(
        ctx.http,
        merchant.token,
        member.customer.customerCode,
      );
      expect(found.body.memberships[0].membership.balance.spendable).toBe(3);
      const events = await listEvents(ctx.http, merchant.token, {
        membershipId: member.membership.id,
      });
      expect(
        events.body.items.filter((e: any) => e.type === 'REDEEM'),
      ).toHaveLength(1);
    });

    it('lets exactly one of two parallel redeems succeed', async () => {
      await earnVisits(3);
      await runJob();
      const results = await Promise.all([
        redeem(ctx.http, merchant.token, member.membership.id),
        redeem(ctx.http, merchant.token, member.membership.id),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      const loser = results.find((r) => r.status === 409)!;
      expect(loser.body.error.code).toBe(ERROR_CODES.INSUFFICIENT_POINTS);
    });

    it('returns 409 CAMPAIGN_PAUSED for a paused campaign', async () => {
      await earnVisits(3);
      await runJob();
      await pause(merchant.token, campaign.id);
      const res = await redeem(ctx.http, merchant.token, member.membership.id);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe(ERROR_CODES.CAMPAIGN_PAUSED);
    });

    it("returns 404 for another merchant's membership", async () => {
      const other = await registerMerchant(ctx.http);
      const res = await redeem(ctx.http, other.token, member.membership.id);
      expect(res.status).toBe(404);
    });

    it('returns 404 for a non-uuid membershipId', async () => {
      const res = await redeem(ctx.http, merchant.token, 'nope');
      expect(res.status).toBe(404);
    });

    it('requires an idempotency key', async () => {
      const res = await redeem(
        ctx.http,
        merchant.token,
        member.membership.id,
        {},
        null,
      );
      expect(res.status).toBe(400);
    });

    it('rejects unknown body fields', async () => {
      const res = await redeem(ctx.http, merchant.token, member.membership.id, {
        points: 3,
      });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(ERROR_CODES.VALIDATION_FAILED);
    });

    it('returns 401 without auth', async () => {
      const res = await redeem(ctx.http, null, member.membership.id);
      expect(res.status).toBe(401);
    });

    it('returns 403 MERCHANT_SUSPENDED for a suspended merchant', async () => {
      const admin = await seedAndLoginAdmin(ctx.http);
      await setStatus(ctx.http, admin, merchant.business.id, 'SUSPENDED');
      const res = await redeem(ctx.http, merchant.token, member.membership.id);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe(ERROR_CODES.MERCHANT_SUSPENDED);
    });
  });

  describe('GET /loyalty/events/{eventId}', () => {
    let eventId: string;
    beforeEach(async () => {
      const res = await earn(ctx.http, merchant.token, member.membership.id);
      eventId = res.body.event.id;
    });

    it('returns the event to the owning merchant', async () => {
      const res = await getEvent(ctx.http, eventId, bearer(merchant.token));
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(eventId);
    });

    it('returns 404 to another merchant', async () => {
      const other = await registerMerchant(ctx.http);
      const res = await getEvent(ctx.http, eventId, bearer(other.token));
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('returns the event to the owning customer', async () => {
      const res = await getEvent(ctx.http, eventId, {
        [CUSTOMER_TOKEN_HEADER]: member.customerToken,
      });
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(eventId);
    });

    it('returns 404 to a different customer', async () => {
      const stranger = await joinCustomer(
        ctx.http,
        campaign.joinCode,
        'Otieno',
      );
      const res = await getEvent(ctx.http, eventId, {
        [CUSTOMER_TOKEN_HEADER]: stranger.customerToken,
      });
      expect(res.status).toBe(404);
    });

    it('returns 404 for a non-uuid id', async () => {
      const res = await getEvent(
        ctx.http,
        'evt_missing',
        bearer(merchant.token),
      );
      expect(res.status).toBe(404);
    });

    it('returns 401 without auth', async () => {
      const res = await getEvent(ctx.http, eventId);
      expect(res.status).toBe(401);
    });
  });
});
