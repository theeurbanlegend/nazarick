import { randomUUID } from 'crypto';
import {
  BLOCKCHAIN_PROVIDER,
  CHAIN,
  CHAIN_ERROR_CODES,
  CUSTOMER_TOKEN_HEADER,
} from '../src/common/constants';
import {
  BlockchainProvider,
  TxRejectedError,
} from '../src/common/clients/chain/blockchain-provider.interface';
import { ChainAnchoringService } from '../src/modules/chain/chain-anchoring.service';
import { ChainConfirmationJob } from '../src/modules/chain/chain-confirmation.job';
import { API, createTestApp } from './support/app';
import { resetDatabase } from './support/db';
import {
  bearer,
  createCampaign,
  earn,
  getEvent,
  joinCustomer,
  lookup,
  redeem,
  registerMerchant,
  seedAndLoginAdmin,
} from './support/fixtures';
import { expectResponseToMatchContract } from './support/openapi-validator';

describe('Chain lifecycle and failures', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let merchant: Awaited<ReturnType<typeof registerMerchant>>;
  let campaign: Record<string, any>;
  let member: Record<string, any>;
  let provider: BlockchainProvider;

  const job = () => ctx.app.get(ChainConfirmationJob);
  const attemptTime = (n: number) =>
    new Date(Date.now() + n * (CHAIN.RETRY_BACKOFF_MS + 1_000));

  const balance = async () => {
    const res = await lookup(
      ctx.http,
      merchant.token,
      member.customer.customerCode,
    );
    return res.body.memberships[0].membership.balance;
  };

  const event = async (id: string) =>
    (await getEvent(ctx.http, id, bearer(merchant.token))).body;

  const rejectSubmissions = (error: Error) =>
    jest.spyOn(provider, 'submitTx').mockRejectedValue(error);

  const exhaustRetries = async () => {
    for (let n = 1; n < CHAIN.MAX_SUBMIT_ATTEMPTS; n++) {
      await job().runOnce(attemptTime(n));
    }
  };

  const failedEarn = async () => {
    const res = await earn(ctx.http, merchant.token, member.membership.id);
    expect(res.status).toBe(201);
    await exhaustRetries();
    return res.body.event.id as string;
  };

  const adminChainFailures = (
    token: string,
    query: Record<string, unknown> = {},
  ) =>
    ctx.http.get(`${API}/admin/chain-failures`).query(query).set(bearer(token));

  beforeAll(async () => {
    ctx = await createTestApp();
    provider = ctx.app.get(BLOCKCHAIN_PROVIDER);
  });
  beforeEach(async () => {
    await resetDatabase(ctx.dataSource);
    merchant = await registerMerchant(ctx.http);
    campaign = await createCampaign(ctx.http, merchant.token, {
      rewardThreshold: 3,
    });
    member = await joinCustomer(ctx.http, campaign.joinCode, 'Chebet');
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });
  afterAll(async () => {
    await ctx.close();
  });

  it('walks an earn from PENDING to CONFIRMED', async () => {
    const res = await earn(ctx.http, merchant.token, member.membership.id);
    expect(res.body.event.chainTx.status).toBe('PENDING');
    await job().runOnce();
    const confirmed = await event(res.body.event.id);
    expect(confirmed.chainTx.status).toBe('CONFIRMED');
    expect(confirmed.chainTx.confirmedAt).toEqual(expect.any(String));
    expect(confirmed.chainTx.errorCode).toBeNull();
  });

  it('anchors a redemption on-chain like an earn', async () => {
    for (let i = 0; i < 3; i++) {
      await earn(ctx.http, merchant.token, member.membership.id);
    }
    await job().runOnce();
    const res = await redeem(ctx.http, merchant.token, member.membership.id);
    expect(res.body.event.chainTx.status).toBe('PENDING');
    expect(res.body.event.chainTx.txHash).toMatch(/^[0-9a-f]{64}$/);
    await job().runOnce();
    expect((await event(res.body.event.id)).chainTx.status).toBe('CONFIRMED');
  });

  describe('submission failure', () => {
    it('answers 201 with NOT_SUBMITTED and counts the points as pending', async () => {
      rejectSubmissions(new TxRejectedError('rejected'));
      const res = await earn(ctx.http, merchant.token, member.membership.id);
      expect(res.status).toBe(201);
      expect(res.body.event.chainTx).toMatchObject({
        status: 'NOT_SUBMITTED',
        txHash: null,
        submittedAt: null,
        confirmedAt: null,
      });
      expect(res.body.membership.balance).toEqual({
        total: 1,
        pending: 1,
        spendable: 0,
      });
    });

    it('does not retry before the backoff has passed', async () => {
      const spy = rejectSubmissions(new Error('down'));
      await earn(ctx.http, merchant.token, member.membership.id);
      await job().runOnce();
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('marks the event FAILED with TX_REJECTED once attempts are exhausted', async () => {
      const spy = rejectSubmissions(new TxRejectedError('rejected'));
      const res = await earn(ctx.http, merchant.token, member.membership.id);
      for (let n = 1; n < CHAIN.MAX_SUBMIT_ATTEMPTS - 1; n++) {
        await job().runOnce(attemptTime(n));
      }
      const before = await event(res.body.event.id);
      expect(before.chainTx.status).toBe('NOT_SUBMITTED');
      expect(spy).toHaveBeenCalledTimes(CHAIN.MAX_SUBMIT_ATTEMPTS - 1);

      await job().runOnce(attemptTime(CHAIN.MAX_SUBMIT_ATTEMPTS));
      const after = await event(res.body.event.id);
      expect(spy).toHaveBeenCalledTimes(CHAIN.MAX_SUBMIT_ATTEMPTS);
      expect(after.chainTx.status).toBe('FAILED');
      expect(after.chainTx.errorCode).toBe(CHAIN_ERROR_CODES.TX_REJECTED);
      expect(after.chainTx.txHash).toBeNull();
    });

    it('marks the event FAILED with PROVIDER_UNAVAILABLE when the provider is down', async () => {
      rejectSubmissions(new Error('down'));
      jest
        .spyOn(provider, 'getTxStatus')
        .mockResolvedValue({ found: false, confirmations: 0 });
      const res = await earn(ctx.http, merchant.token, member.membership.id);
      expect(res.body.event.chainTx.status).toBe('NOT_SUBMITTED');
      await exhaustRetries();
      const failed = await event(res.body.event.id);
      expect(failed.chainTx.status).toBe('FAILED');
      expect(failed.chainTx.errorCode).toBe(
        CHAIN_ERROR_CODES.PROVIDER_UNAVAILABLE,
      );
    });

    it('credits a transient failure after a successful retry', async () => {
      jest
        .spyOn(provider, 'submitTx')
        .mockRejectedValueOnce(new Error('timeout'));
      const res = await earn(ctx.http, merchant.token, member.membership.id);
      expect(res.body.event.chainTx.status).toBe('NOT_SUBMITTED');

      await ctx.app.get(ChainAnchoringService).retryUnsubmitted(attemptTime(1));
      const pending = await event(res.body.event.id);
      expect(pending.chainTx.status).toBe('PENDING');
      expect(pending.chainTx.txHash).toMatch(/^[0-9a-f]{64}$/);
      expect(await balance()).toEqual({ total: 1, pending: 1, spendable: 0 });

      await job().runOnce();
      expect((await event(res.body.event.id)).chainTx.status).toBe('CONFIRMED');
      expect(await balance()).toEqual({ total: 1, pending: 0, spendable: 1 });
    });
  });

  describe('failed events', () => {
    it('count in neither pending nor spendable', async () => {
      await earn(ctx.http, merchant.token, member.membership.id);
      await job().runOnce();
      rejectSubmissions(new TxRejectedError('rejected'));
      await failedEarn();
      expect(await balance()).toEqual({ total: 1, pending: 0, spendable: 1 });
    });

    it('cannot be redeemed against', async () => {
      rejectSubmissions(new TxRejectedError('rejected'));
      for (let i = 0; i < 3; i++) await failedEarn();
      const res = await redeem(ctx.http, merchant.token, member.membership.id);
      expect(res.status).toBe(409);
      expect(res.body.error.details).toEqual({ spendable: 0, required: 3 });
    });

    it('appear in /admin/chain-failures and nowhere else in that list', async () => {
      const good = await earn(ctx.http, merchant.token, member.membership.id);
      await job().runOnce();
      rejectSubmissions(new TxRejectedError('rejected'));
      const failedId = await failedEarn();
      const admin = await seedAndLoginAdmin(ctx.http);

      const res = await adminChainFailures(admin);
      expectResponseToMatchContract(res, 'GET', '/admin/chain-failures');
      expect(res.status).toBe(200);
      expect(res.body.items.map((e: any) => e.id)).toEqual([failedId]);
      expect(res.body.items[0].chainTx.status).toBe('FAILED');
      expect(res.body.items[0].chainTx.errorCode).toBe(
        CHAIN_ERROR_CODES.TX_REJECTED,
      );
      expect(res.body.items.map((e: any) => e.id)).not.toContain(
        good.body.event.id,
      );
      expect(res.body.nextCursor).toBeNull();
    });

    it('paginate in /admin/chain-failures', async () => {
      rejectSubmissions(new TxRejectedError('rejected'));
      const ids = [await failedEarn(), await failedEarn(), await failedEarn()];
      const admin = await seedAndLoginAdmin(ctx.http);

      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const res = await adminChainFailures(admin, {
          limit: 2,
          ...(cursor ? { cursor } : {}),
        });
        expectResponseToMatchContract(res, 'GET', '/admin/chain-failures');
        expect(res.status).toBe(200);
        seen.push(...res.body.items.map((e: any) => e.id));
        cursor = res.body.nextCursor;
      } while (cursor);
      expect([...seen].sort()).toEqual([...ids].sort());
    });

    it('show in overview.chain.failed and not in pointsIssued', async () => {
      await earn(ctx.http, merchant.token, member.membership.id);
      await job().runOnce();
      rejectSubmissions(new TxRejectedError('rejected'));
      await failedEarn();

      const res = await ctx.http
        .get(`${API}/merchant/overview`)
        .set(bearer(merchant.token));
      expectResponseToMatchContract(res, 'GET', '/merchant/overview');
      expect(res.status).toBe(200);
      expect(res.body.chain).toEqual({ pending: 0, failed: 1, confirmed: 1 });
      expect(res.body.pointsIssued).toBe(1);
      expect(res.body.pointsOutstanding).toBe(1);
    });

    it('are visible to the customer as FAILED without credit', async () => {
      rejectSubmissions(new TxRejectedError('rejected'));
      const failedId = await failedEarn();
      const res = await ctx.http
        .get(`${API}/customer/me`)
        .set(CUSTOMER_TOKEN_HEADER, member.customerToken);
      expectResponseToMatchContract(res, 'GET', '/customer/me');
      expect(res.body.recentEvents[0].id).toBe(failedId);
      expect(res.body.recentEvents[0].chainTx.status).toBe('FAILED');
      expect(res.body.memberships[0].membership.balance).toEqual({
        total: 0,
        pending: 0,
        spendable: 0,
      });
    });
  });

  it('keeps a failed redemption deducted and never reverses it', async () => {
    for (let i = 0; i < 3; i++) {
      await earn(ctx.http, merchant.token, member.membership.id);
    }
    await job().runOnce();
    rejectSubmissions(new TxRejectedError('rejected'));
    const res = await redeem(
      ctx.http,
      merchant.token,
      member.membership.id,
      {},
      randomUUID(),
    );
    expect(res.status).toBe(201);
    expect(res.body.event.chainTx.status).toBe('NOT_SUBMITTED');
    expect(res.body.membership.balance.spendable).toBe(0);
    await exhaustRetries();
    expect((await event(res.body.event.id)).chainTx.status).toBe('FAILED');
    expect((await balance()).spendable).toBe(0);
  });
});
