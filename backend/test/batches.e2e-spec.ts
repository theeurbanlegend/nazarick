import {
  BATCH,
  BLOCKCHAIN_PROVIDER,
  CHAIN,
  CHAIN_ERROR_CODES,
  CUSTOMER_TOKEN_HEADER,
  ERROR_CODES,
  FAKE_CHAIN,
} from '../src/common/constants';
import {
  BlockchainProvider,
  TxRejectedError,
} from '../src/common/clients/chain/blockchain-provider.interface';
import { sharedFakeChainState } from '../src/common/clients/chain/fake-chain.state';
import { ChainStatus } from '../src/common/types/enums';
import { AppConfig } from '../src/config/app-config.service';
import { ChainBatch, Membership } from '../src/database/entities';
import { ChainConfirmationJob } from '../src/modules/chain/chain-confirmation.job';
import { PositionKeys } from '../src/modules/chain/position-keys';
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

describe('Token batches', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let merchant: Awaited<ReturnType<typeof registerMerchant>>;
  let campaign: Record<string, any>;
  let member: Record<string, any>;
  let provider: BlockchainProvider;

  const job = () => ctx.app.get(ChainConfirmationJob);
  const batches = () =>
    ctx.dataSource
      .getRepository(ChainBatch)
      .find({ order: { createdAt: 'ASC' } });
  const membershipRow = (id = member.membership.id) =>
    ctx.dataSource.getRepository(Membership).findOneByOrFail({ id });
  const earnOnce = async (membershipId = member.membership.id) => {
    const res = await earn(ctx.http, merchant.token, membershipId);
    expect(res.status).toBe(201);
    return res.body.event.id as string;
  };
  const event = async (id: string) =>
    (await getEvent(ctx.http, id, bearer(merchant.token))).body;
  const balance = async (customerCode = member.customer.customerCode) => {
    const res = await lookup(ctx.http, merchant.token, customerCode);
    return res.body.memberships[0].membership.balance;
  };
  const holding = (
    membershipId = member.membership.id,
    token = member.customerToken,
  ) =>
    ctx.http
      .get(`${API}/customer/me/memberships/${membershipId}/holding`)
      .set(CUSTOMER_TOKEN_HEADER, token);
  // Everything waiting becomes as old as the maximum age allows.
  const ageQueue = async () => {
    const age = `${BATCH.MAX_AGE_MINUTES + 1} minutes`;
    await ctx.dataSource.query(
      `UPDATE chain_transactions SET created_at = created_at - $1::interval WHERE status = $2 AND batch_id IS NULL`,
      [age, ChainStatus.NOT_SUBMITTED],
    );
    await ctx.dataSource.query(
      `UPDATE memberships SET joined_at = joined_at - $1::interval WHERE position_confirmed_at IS NULL`,
      [age],
    );
  };
  const sendDue = async () => {
    await ageQueue();
    await job().runOnce();
  };
  const sendAndConfirm = async () => {
    await sendDue();
    await job().runOnce();
  };
  const afterBackoff = (n = 1) =>
    new Date(Date.now() + n * (CHAIN.RETRY_BACKOFF_MS + 1_000));
  const afterExpiry = () =>
    new Date(
      Date.now() + FAKE_CHAIN.BATCH_TTL_MS + BATCH.EXPIRY_GRACE_MS + 1_000,
    );
  // Moves the clock the fake chain reads along with the job's.
  const tickAt = async (at: Date) => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(at.getTime());
    try {
      await job().runOnce(at);
    } finally {
      clock.mockRestore();
    }
  };
  const notOnChain = () =>
    jest
      .spyOn(provider, 'getTxStatus')
      .mockResolvedValue({ found: false, confirmations: 0 });

  beforeAll(async () => {
    ctx = await createTestApp();
    provider = ctx.app.get(BLOCKCHAIN_PROVIDER);
  });
  beforeEach(async () => {
    await resetDatabase(ctx.dataSource);
    sharedFakeChainState.positions.clear();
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

  describe('when a batch is sent', () => {
    it('waits until the oldest queued item reaches the maximum age', async () => {
      const id = await earnOnce();
      await job().runOnce();
      expect(await batches()).toHaveLength(0);
      expect((await event(id)).chainTx.status).toBe(ChainStatus.NOT_SUBMITTED);

      await sendDue();
      const [batch] = await batches();
      expect(batch).toMatchObject({ status: ChainStatus.PENDING, actions: 1 });
      expect((await event(id)).chainTx).toMatchObject({
        status: ChainStatus.PENDING,
        txHash: batch.txHash,
      });

      await job().runOnce();
      expect((await batches())[0].status).toBe(ChainStatus.CONFIRMED);
      expect((await event(id)).chainTx.status).toBe(ChainStatus.CONFIRMED);
      expect(await balance()).toMatchObject({ spendable: 1, pending: 0 });
    });

    it('goes at once when enough positions are waiting to fill it', async () => {
      const config = ctx.app.get(AppConfig);
      const get = config.get.bind(config);
      jest
        .spyOn(config, 'get')
        .mockImplementation((key) =>
          key === 'BATCH_MAX_ACTIONS' ? 2 : get(key),
        );
      await job().runOnce();
      expect(await batches()).toHaveLength(0);

      await joinCustomer(ctx.http, campaign.joinCode, 'Otieno');
      await joinCustomer(ctx.http, campaign.joinCode, 'Wanjiru');
      await job().runOnce();
      expect(await batches()).toMatchObject([
        { status: ChainStatus.PENDING, actions: 2 },
      ]);

      // The third position waits for the next batch.
      await job().runOnce();
      await sendDue();
      expect(await batches()).toMatchObject([
        { status: ChainStatus.CONFIRMED },
        { status: ChainStatus.PENDING, actions: 1 },
      ]);
    });

    it('creates the position of a member who has no points yet', async () => {
      expect((await holding()).status).toBe(404);
      await sendAndConfirm();

      expect((await membershipRow()).positionConfirmedAt).not.toBeNull();
      const res = await holding();
      expectResponseToMatchContract(
        res,
        'GET',
        '/customer/me/memberships/{membershipId}/holding',
      );
      expect(res.body).toMatchObject({
        membershipId: member.membership.id,
        quantity: 0,
        membershipToken: true,
        confirmedBalance: 0,
        matchesLedger: true,
      });
    });

    it('sends one net action per position: a join, earns and a redemption together', async () => {
      await earnOnce();
      await earnOnce();
      await earnOnce();
      await sendAndConfirm();

      const other = await joinCustomer(ctx.http, campaign.joinCode, 'Otieno');
      const redeemed = await redeem(
        ctx.http,
        merchant.token,
        member.membership.id,
      );
      expect(redeemed.status).toBe(201);
      const earned = [
        await earnOnce(),
        await earnOnce(other.membership.id),
        await earnOnce(other.membership.id),
      ];
      await sendDue();
      const [, batch] = await batches();
      expect(batch).toMatchObject({ status: ChainStatus.PENDING, actions: 2 });
      for (const id of [redeemed.body.event.id, ...earned]) {
        expect((await event(id)).chainTx.txHash).toBe(batch.txHash);
      }

      await job().runOnce();
      expect((await holding()).body).toMatchObject({
        quantity: 1,
        confirmedBalance: 1,
        matchesLedger: true,
      });
      const theirs = await holding(other.membership.id, other.customerToken);
      expect(theirs.body).toMatchObject({ quantity: 2, matchesLedger: true });
      expect(theirs.body.assetName).toBe(
        ctx.app.get(PositionKeys).of({
          customerId: other.customer.id,
          campaignId: campaign.id,
        }).campaignTag,
      );
    });

    it('holds new events back while a batch is in flight', async () => {
      const first = await earnOnce();
      await sendDue();
      const second = await earnOnce();
      const pending = notOnChain();
      await sendDue();
      expect(await batches()).toHaveLength(1);
      expect((await event(second)).chainTx.status).toBe(
        ChainStatus.NOT_SUBMITTED,
      );

      pending.mockRestore();
      await job().runOnce();
      expect((await event(first)).chainTx.status).toBe(ChainStatus.CONFIRMED);
      expect(await batches()).toMatchObject([
        { status: ChainStatus.CONFIRMED },
        { status: ChainStatus.PENDING },
      ]);
    });

    it('allows one batch in flight in the database too', async () => {
      await earnOnce();
      await sendDue();
      const [batch] = await batches();
      await expect(
        ctx.dataSource.getRepository(ChainBatch).save({
          network: batch.network,
          actions: 1,
          builtTxHash: 'a'.repeat(64),
          expiresAt: new Date(),
        }),
      ).rejects.toThrow(/UQ_chain_batches_one_in_flight/);
    });
  });

  describe('GET /customer/me/memberships/{membershipId}/holding', () => {
    it("returns 404 for another customer's membership", async () => {
      await sendAndConfirm();
      const other = await joinCustomer(ctx.http, campaign.joinCode, 'Otieno');
      const res = await holding(member.membership.id, other.customerToken);
      expect(res.status).toBe(404);
    });

    it('reports a chain that disagrees with the ledger', async () => {
      await earnOnce();
      await sendAndConfirm();
      for (const position of sharedFakeChainState.positions.values()) {
        position.points = 5n;
      }
      expect((await holding()).body).toMatchObject({
        quantity: 5,
        confirmedBalance: 1,
        matchesLedger: false,
      });
    });
  });

  describe('POINTS_CONFIRMING', () => {
    const retryAfter = async () => {
      const res = await redeem(ctx.http, merchant.token, member.membership.id);
      expect(res.body.error.code).toBe(ERROR_CODES.POINTS_CONFIRMING);
      return res.body.error.details.retryAfterSeconds as number;
    };
    const maxAgeSeconds = BATCH.MAX_AGE_MINUTES * 60;

    it('estimates the wait from the batch rule', async () => {
      await earnOnce();
      await earnOnce();
      await earnOnce();
      const queued = await retryAfter();
      expect(queued).toBeLessThanOrEqual(
        maxAgeSeconds + BATCH.CONFIRM_ESTIMATE_SECONDS,
      );
      expect(queued).toBeGreaterThan(maxAgeSeconds);

      await ageQueue();
      expect(await retryAfter()).toBe(BATCH.CONFIRM_ESTIMATE_SECONDS);

      await job().runOnce();
      expect(await retryAfter()).toBe(BATCH.CONFIRM_ESTIMATE_SECONDS);
      expect(await batches()).toHaveLength(1);
    });

    it('counts the batch in flight when the points wait for the next one', async () => {
      await sendDue();
      await earnOnce();
      await earnOnce();
      await earnOnce();
      await ageQueue();
      expect(await retryAfter()).toBe(2 * BATCH.CONFIRM_ESTIMATE_SECONDS);
    });
  });

  describe('failures', () => {
    it('requeues every event of a refused batch and sends them again', async () => {
      const id = await earnOnce();
      jest
        .spyOn(provider, 'submitTx')
        .mockRejectedValueOnce(new TxRejectedError('refused'));
      await sendDue();
      expect(await batches()).toMatchObject([
        {
          status: ChainStatus.FAILED,
          errorCode: CHAIN_ERROR_CODES.TX_REJECTED,
        },
      ]);
      expect((await event(id)).chainTx).toMatchObject({
        status: ChainStatus.NOT_SUBMITTED,
        errorCode: CHAIN_ERROR_CODES.TX_REJECTED,
        txHash: null,
      });
      expect((await membershipRow()).positionBatchId).toBeNull();

      await job().runOnce();
      await job().runOnce();
      expect((await batches())[1].status).toBe(ChainStatus.CONFIRMED);
      expect((await event(id)).chainTx).toMatchObject({
        status: ChainStatus.CONFIRMED,
        errorCode: null,
      });
      expect((await holding()).body).toMatchObject({
        quantity: 1,
        matchesLedger: true,
      });
    });

    it('shows requeued earns as failures to admins and merchants until they confirm', async () => {
      const admin = await seedAndLoginAdmin(ctx.http);
      await job().runOnce();
      const id = await earnOnce();
      jest
        .spyOn(provider, 'submitTx')
        .mockRejectedValueOnce(new TxRejectedError('refused'));
      await sendDue();

      const failures = await ctx.http
        .get(`${API}/admin/chain-failures`)
        .set(bearer(admin));
      expectResponseToMatchContract(failures, 'GET', '/admin/chain-failures');
      expect(failures.body.items.map((e: { id: string }) => e.id)).toEqual([
        id,
      ]);

      const overview = await ctx.http
        .get(`${API}/merchant/overview`)
        .set(bearer(merchant.token));
      expectResponseToMatchContract(overview, 'GET', '/merchant/overview');
      expect(overview.body.chain).toEqual({
        pending: 0,
        failed: 1,
        confirmed: 0,
      });

      await job().runOnce();
      await job().runOnce();
      const after = await ctx.http
        .get(`${API}/admin/chain-failures`)
        .set(bearer(admin));
      expect(after.body.items).toEqual([]);
    });

    it('submits the same transaction again when the provider was down', async () => {
      const id = await earnOnce();
      const submit = jest
        .spyOn(provider, 'submitTx')
        .mockRejectedValueOnce(new Error('unreachable'));
      await sendDue();
      const [waiting] = await batches();
      expect(waiting).toMatchObject({
        status: ChainStatus.NOT_SUBMITTED,
        errorCode: CHAIN_ERROR_CODES.PROVIDER_UNAVAILABLE,
      });

      await job().runOnce();
      expect(submit).toHaveBeenCalledTimes(1);
      await job().runOnce(afterBackoff());
      expect(submit).toHaveBeenCalledTimes(2);
      expect(submit.mock.calls[1][0]).toBe(waiting.txCbor);
      expect((await batches())[0].status).toBe(ChainStatus.PENDING);
      expect((await event(id)).chainTx.txHash).toBe(waiting.builtTxHash);
    });

    it('recognises a transaction that landed although the answer was lost', async () => {
      await earnOnce();
      const submit = jest
        .spyOn(provider, 'submitTx')
        .mockRejectedValueOnce(new Error('timed out'));
      await sendDue();
      jest
        .spyOn(provider, 'getTxStatus')
        .mockResolvedValue({ found: true, confirmations: 1 });
      await job().runOnce(afterBackoff());
      expect(submit).toHaveBeenCalledTimes(1);
      expect((await batches())[0].status).toBe(ChainStatus.PENDING);
    });

    it('waits for the outcome when a refusal follows a lost answer', async () => {
      const id = await earnOnce();
      jest
        .spyOn(provider, 'submitTx')
        .mockRejectedValueOnce(new Error('timed out'))
        .mockRejectedValueOnce(new TxRejectedError('already known'));
      notOnChain();
      await sendDue();
      await job().runOnce(afterBackoff());
      expect(await batches()).toMatchObject([
        { status: ChainStatus.NOT_SUBMITTED, txCbor: null },
      ]);

      await tickAt(afterExpiry());
      const [gaveUp, next] = await batches();
      expect(gaveUp.status).toBe(ChainStatus.FAILED);
      expect((await event(id)).chainTx).toMatchObject({
        status: ChainStatus.PENDING,
        txHash: next.txHash,
      });
    });

    it('requeues a batch that never shows up before its validity ends', async () => {
      const id = await earnOnce();
      await sendDue();
      const missing = notOnChain();
      await job().runOnce(afterBackoff());
      expect((await batches())[0].status).toBe(ChainStatus.PENDING);

      await tickAt(afterExpiry());
      const [lost, next] = await batches();
      expect(lost).toMatchObject({
        status: ChainStatus.FAILED,
        errorCode: CHAIN_ERROR_CODES.CONFIRMATION_TIMEOUT,
      });
      // The earn is never FAILED: it rides the next batch.
      expect((await event(id)).chainTx).toMatchObject({
        status: ChainStatus.PENDING,
        txHash: next.txHash,
      });
      expect(next.txHash).not.toBe(lost.builtTxHash);
      expect(await balance()).toMatchObject({ spendable: 0, pending: 1 });

      missing.mockRestore();
      await job().runOnce();
      expect((await event(id)).chainTx.status).toBe(ChainStatus.CONFIRMED);
    });

    it('sets aside a redemption the chain has no points for', async () => {
      await earnOnce();
      await earnOnce();
      await earnOnce();
      await sendAndConfirm();
      for (const position of sharedFakeChainState.positions.values()) {
        position.points = 0n;
      }
      const redeemed = await redeem(
        ctx.http,
        merchant.token,
        member.membership.id,
      );
      await sendDue();
      expect(await batches()).toHaveLength(1);
      expect((await event(redeemed.body.event.id)).chainTx).toMatchObject({
        status: ChainStatus.NOT_SUBMITTED,
        errorCode: CHAIN_ERROR_CODES.LEDGER_DIVERGED,
      });

      await sendDue();
      expect(await batches()).toHaveLength(1);
    });
  });

  describe('a rollback', () => {
    it('builds nothing while a confirmed batch is missing, then posts it again', async () => {
      const first = await earnOnce();
      await sendAndConfirm();
      const second = await earnOnce();
      const missing = notOnChain();
      sharedFakeChainState.positions.clear();

      await sendDue();
      expect(await batches()).toHaveLength(1);
      expect((await event(first)).chainTx.status).toBe(ChainStatus.CONFIRMED);

      await tickAt(afterExpiry());
      missing.mockRestore();
      const [lost, reposted] = await batches();
      expect(lost).toMatchObject({
        status: ChainStatus.FAILED,
        errorCode: CHAIN_ERROR_CODES.ROLLED_BACK,
      });
      expect(reposted).toMatchObject({
        status: ChainStatus.PENDING,
        actions: 1,
      });
      expect((await event(first)).chainTx).toMatchObject({
        status: ChainStatus.PENDING,
        txHash: reposted.txHash,
      });
      expect((await membershipRow()).positionConfirmedAt).toBeNull();

      await job().runOnce();
      expect((await batches())[1].status).toBe(ChainStatus.CONFIRMED);
      for (const id of [first, second]) {
        expect((await event(id)).chainTx.status).toBe(ChainStatus.CONFIRMED);
      }
      expect((await holding()).body).toMatchObject({
        quantity: 2,
        matchesLedger: true,
      });
    });
  });
});
