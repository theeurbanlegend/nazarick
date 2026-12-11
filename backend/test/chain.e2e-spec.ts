import { randomUUID } from 'crypto';
import {
  buildEventsTree,
  buildStateTree,
  EMPTY_ROOT,
  genesisHeader,
  headerHash,
  verifyMembership,
} from 'nazarick-off-chain/ledger';
import {
  BLOCKCHAIN_PROVIDER,
  CHAIN,
  CHAIN_ANCHOR,
  CHAIN_ERROR_CODES,
  CUSTOMER_TOKEN_HEADER,
  ERROR_CODES,
} from '../src/common/constants';
import {
  BlockchainProvider,
  TxRejectedError,
} from '../src/common/clients/chain/blockchain-provider.interface';
import {
  ChainAnchor,
  CheckpointHeader,
} from '../src/common/clients/chain/chain-anchor.interface';
import { sharedFakeChainState } from '../src/common/clients/chain/fake-chain.state';
import { ChainStatus, Network } from '../src/common/types/enums';
import {
  ChainAnchoringService,
  headerOf,
} from '../src/modules/chain/chain-anchoring.service';
import { ChainConfirmationJob } from '../src/modules/chain/chain-confirmation.job';
import { LedgerService } from '../src/modules/ledger/ledger.service';
import { Checkpoint, LoyaltyEvent } from '../src/database/entities';
import { API, createTestApp } from './support/app';
import { checkpointAndConfirm, windowsLater } from './support/checkpoints';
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

describe('Ledger checkpoints', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let merchant: Awaited<ReturnType<typeof registerMerchant>>;
  let campaign: Record<string, any>;
  let member: Record<string, any>;
  let provider: BlockchainProvider;

  const job = () => ctx.app.get(ChainConfirmationJob);
  const checkpoints = () => ctx.dataSource.getRepository(Checkpoint);
  const allCheckpoints = () =>
    checkpoints().find({ order: { createdAt: 'ASC' } });
  const afterBackoff = (base: Date, n = 1) =>
    new Date(base.getTime() + n * (CHAIN.RETRY_BACKOFF_MS + 1_000));

  const earnOnce = async () => {
    const res = await earn(ctx.http, merchant.token, member.membership.id);
    expect(res.status).toBe(201);
    return res.body.event.id as string;
  };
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
  const proof = (
    membershipId = member.membership.id,
    token = member.customerToken,
  ) =>
    ctx.http
      .get(`${API}/customer/me/memberships/${membershipId}/proof`)
      .set(CUSTOMER_TOKEN_HEADER, token);
  const stillUnconfirmed = () =>
    jest
      .spyOn(provider, 'getTxStatus')
      .mockResolvedValue({ found: false, confirmations: 0 });
  const rejectSubmissions = () =>
    jest
      .spyOn(provider, 'submitTx')
      .mockRejectedValue(new TxRejectedError('rejected'));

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
    sharedFakeChainState.head = null;
  });
  afterAll(async () => {
    await ctx.close();
  });

  describe('checkpoint window', () => {
    it('commits waiting events once their window ends, then confirms them together', async () => {
      const ids = [await earnOnce(), await earnOnce()];
      await job().runOnce();
      expect(await allCheckpoints()).toHaveLength(0);

      const at = windowsLater(ctx.app);
      await job().runOnce(at);
      const [cp] = await allCheckpoints();
      expect(cp).toMatchObject({
        epoch: 1,
        status: ChainStatus.PENDING,
        express: false,
      });
      const pending = await Promise.all(ids.map(event));
      expect(pending.map((e) => e.chainTx.status)).toEqual([
        'PENDING',
        'PENDING',
      ]);
      expect(pending.map((e) => e.chainTx.txHash)).toEqual([
        cp.txHash,
        cp.txHash,
      ]);
      expect(await balance()).toEqual({ total: 2, pending: 2, spendable: 0 });

      await job().runOnce(at);
      const confirmed = await event(ids[0]);
      expect(confirmed.chainTx.status).toBe('CONFIRMED');
      expect(confirmed.chainTx.confirmedAt).toEqual(expect.any(String));
      expect(await balance()).toEqual({ total: 2, pending: 0, spendable: 2 });
    });

    it('skips an empty window', async () => {
      await job().runOnce(windowsLater(ctx.app));
      await job().runOnce(windowsLater(ctx.app, 2));
      expect(await allCheckpoints()).toHaveLength(0);

      await earnOnce();
      await checkpointAndConfirm(ctx.app);
      expect((await allCheckpoints()).map((c) => c.epoch)).toEqual([1]);
    });

    it('chains each header to the previous one, starting from genesis', async () => {
      await earnOnce();
      await checkpointAndConfirm(ctx.app);
      await earnOnce();
      await job().runOnce(windowsLater(ctx.app, 2));
      await job().runOnce(windowsLater(ctx.app, 2));
      const [first, second] = await allCheckpoints();
      const genesis = await ctx.app
        .get<ChainAnchor>(CHAIN_ANCHOR)
        .genesisHeader();
      expect(first.prevHeaderHash).toBe(headerHash(genesis));
      expect(second).toMatchObject({ epoch: 2, status: ChainStatus.CONFIRMED });
      expect(second.prevHeaderHash).toBe(headerHash(headerOf(first)));
      expect(second.postedAt).toBeGreaterThan(first.postedAt);
      expect(second.attestationsRoot).toBe(EMPTY_ROOT);
    });

    it('records a redemption in the next checkpoint', async () => {
      for (let i = 0; i < 3; i++) await earnOnce();
      await checkpointAndConfirm(ctx.app);
      const res = await redeem(ctx.http, merchant.token, member.membership.id);
      expect(res.status).toBe(201);
      expect(res.body.event.chainTx).toMatchObject({
        status: 'NOT_SUBMITTED',
        txHash: null,
      });
      expect(res.body.membership.balance.spendable).toBe(0);

      await job().runOnce(windowsLater(ctx.app, 2));
      await job().runOnce(windowsLater(ctx.app, 2));
      expect((await event(res.body.event.id)).chainTx.status).toBe('CONFIRMED');
      const [, second] = await allCheckpoints();
      const balances = await ctx.app
        .get(LedgerService)
        .checkpointBalances(second.epoch, null);
      expect(balances).toEqual([
        {
          businessId: merchant.business.id,
          membershipId: member.membership.id,
          balance: 0,
        },
      ]);
    });
  });

  it('gives the same roots for the same events', async () => {
    const ids = [await earnOnce(), await earnOnce(), await earnOnce()];
    await checkpointAndConfirm(ctx.app);
    const [cp] = await allCheckpoints();

    const state = await buildStateTree(
      await ctx.app.get(LedgerService).checkpointBalances(cp.epoch, null),
    );
    expect(state.root).toBe(cp.stateRoot);
    const events = await ctx.dataSource
      .getRepository(LoyaltyEvent)
      .findBy(ids.map((id) => ({ id })));
    const tree = await buildEventsTree(
      events.reverse().map((e) => ({
        eventId: e.id,
        type: e.type,
        membershipId: e.membershipId,
        pointsDelta: e.pointsDelta,
      })),
    );
    expect(tree.root).toBe(cp.eventsRoot);
  });

  describe('one checkpoint in flight', () => {
    it('holds new events back until the one in flight confirms', async () => {
      await earnOnce();
      const status = stillUnconfirmed();
      await job().runOnce(windowsLater(ctx.app));
      const late = await earnOnce();
      await job().runOnce(windowsLater(ctx.app, 2));
      expect(await allCheckpoints()).toHaveLength(1);
      expect((await event(late)).chainTx).toMatchObject({
        status: 'NOT_SUBMITTED',
        txHash: null,
      });

      status.mockRestore();
      await job().runOnce(windowsLater(ctx.app, 2));
      await job().runOnce(windowsLater(ctx.app, 2));
      expect((await allCheckpoints()).map((c) => [c.epoch, c.status])).toEqual([
        [1, ChainStatus.CONFIRMED],
        [2, ChainStatus.PENDING],
      ]);
    });

    it('is enforced by the database too', async () => {
      await earnOnce();
      stillUnconfirmed();
      await job().runOnce(windowsLater(ctx.app));
      const [cp] = await allCheckpoints();
      await expect(
        checkpoints().insert({
          ...cp,
          id: randomUUID(),
          epoch: 2,
          status: ChainStatus.NOT_SUBMITTED,
        }),
      ).rejects.toThrow(/UQ_checkpoints_one_in_flight/);
    });
  });

  describe('express checkpoints', () => {
    it('commits one at once when a redemption needs pending points', async () => {
      for (let i = 0; i < 3; i++) await earnOnce();
      const res = await redeem(ctx.http, merchant.token, member.membership.id);
      expectResponseToMatchContract(res, 'POST', '/loyalty/redeem');
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe(ERROR_CODES.POINTS_CONFIRMING);
      expect(res.body.error.details).toEqual({
        spendable: 0,
        pending: 3,
        required: 3,
        retryAfterSeconds: 60,
      });
      const [cp] = await allCheckpoints();
      expect(cp).toMatchObject({
        express: true,
        expressBusinessIds: [merchant.business.id],
        status: ChainStatus.PENDING,
      });

      await job().runOnce();
      const retry = await redeem(
        ctx.http,
        merchant.token,
        member.membership.id,
      );
      expect(retry.status).toBe(201);
    });

    it('does not spend the allowance when the points are already on their way', async () => {
      for (let i = 0; i < 3; i++) await earnOnce();
      stillUnconfirmed();
      await job().runOnce(windowsLater(ctx.app));
      const res = await redeem(ctx.http, merchant.token, member.membership.id);
      expect(res.body.error.details.retryAfterSeconds).toBe(60);
      expect((await allCheckpoints()).map((c) => c.express)).toEqual([false]);
    });

    it('waits for the next window once the monthly allowance is used', async () => {
      await checkpoints().insert(
        Array.from({ length: 10 }, (_, i) => ({
          epoch: i + 1,
          prevHeaderHash: EMPTY_ROOT,
          stateRoot: EMPTY_ROOT,
          eventsRoot: EMPTY_ROOT,
          attestationsRoot: EMPTY_ROOT,
          postedAt: i + 1,
          express: true,
          expressBusinessIds: [merchant.business.id],
          network: Network.PREPROD,
          status: ChainStatus.CONFIRMED,
          txHash: 'ab'.repeat(32),
          confirmedAt: new Date(),
        })),
      );
      for (let i = 0; i < 3; i++) await earnOnce();
      const before = ctx.app.get(ChainAnchoringService).secondsToNextWindow();
      const res = await redeem(ctx.http, merchant.token, member.membership.id);
      expect(res.body.error.code).toBe(ERROR_CODES.POINTS_CONFIRMING);
      const { retryAfterSeconds } = res.body.error.details;
      expect(retryAfterSeconds).toBeLessThanOrEqual(before);
      expect(retryAfterSeconds).toBeGreaterThan(before - 5);
      expect(await allCheckpoints()).toHaveLength(10);
    });

    it('still answers INSUFFICIENT_POINTS when pending points would not cover it', async () => {
      await earnOnce();
      const res = await redeem(ctx.http, merchant.token, member.membership.id);
      expect(res.body.error.code).toBe(ERROR_CODES.INSUFFICIENT_POINTS);
      expect(res.body.error.details).toEqual({
        spendable: 0,
        pending: 1,
        required: 3,
      });
      expect(await allCheckpoints()).toHaveLength(0);
    });
  });

  describe('failures', () => {
    it('rebuilds a rejected checkpoint with the same epoch and roots', async () => {
      const id = await earnOnce();
      jest
        .spyOn(provider, 'submitTx')
        .mockRejectedValueOnce(new TxRejectedError('rejected'));
      const at = windowsLater(ctx.app);
      await job().runOnce(at);
      const [rejected] = await allCheckpoints();
      expect(rejected).toMatchObject({
        epoch: 1,
        status: ChainStatus.NOT_SUBMITTED,
        errorCode: CHAIN_ERROR_CODES.TX_REJECTED,
        txCbor: null,
        submitAttempts: 1,
      });
      expect((await event(id)).chainTx.status).toBe('NOT_SUBMITTED');

      await job().runOnce(afterBackoff(at));
      const [rebuilt, ...others] = await allCheckpoints();
      expect(others).toHaveLength(0);
      expect(rebuilt).toMatchObject({
        id: rejected.id,
        epoch: 1,
        status: ChainStatus.PENDING,
        stateRoot: rejected.stateRoot,
        eventsRoot: rejected.eventsRoot,
        submitAttempts: 2,
      });
      expect((await event(id)).chainTx.txHash).toBe(rebuilt.txHash);
    });

    it('rebuilds a checkpoint that never shows up on-chain', async () => {
      await earnOnce();
      const status = stillUnconfirmed();
      const at = windowsLater(ctx.app);
      await job().runOnce(at);
      const [first] = await allCheckpoints();
      const timedOut = new Date(
        at.getTime() + CHAIN.PENDING_TIMEOUT_MS + 1_000,
      );
      await job().runOnce(timedOut);
      expect((await allCheckpoints())[0]).toMatchObject({
        status: ChainStatus.NOT_SUBMITTED,
        errorCode: CHAIN_ERROR_CODES.CONFIRMATION_TIMEOUT,
        txHash: null,
      });
      status.mockRestore();
      await job().runOnce(afterBackoff(timedOut));
      const [again] = await allCheckpoints();
      expect(again).toMatchObject({
        id: first.id,
        epoch: 1,
        status: ChainStatus.PENDING,
      });
    });

    describe('once attempts are exhausted', () => {
      const exhaust = async (from: Date) => {
        for (let n = 1; n < CHAIN.MAX_SUBMIT_ATTEMPTS; n++) {
          await job().runOnce(afterBackoff(from, n));
        }
      };

      it('fails the checkpoint, frees the epoch and requeues all its events', async () => {
        for (let i = 0; i < 3; i++) await earnOnce();
        await checkpointAndConfirm(ctx.app);
        const earned = await earnOnce();
        const redeemed = await redeem(
          ctx.http,
          merchant.token,
          member.membership.id,
        );
        expect(redeemed.status).toBe(201);

        rejectSubmissions();
        const at = windowsLater(ctx.app, 2);
        await job().runOnce(at);
        await exhaust(at);
        const failed = (await allCheckpoints())[1];
        expect(failed).toMatchObject({
          epoch: 2,
          status: ChainStatus.FAILED,
          errorCode: CHAIN_ERROR_CODES.TX_REJECTED,
        });
        expect((await event(earned)).chainTx).toMatchObject({
          status: 'NOT_SUBMITTED',
          errorCode: CHAIN_ERROR_CODES.TX_REJECTED,
          txHash: null,
        });
        expect((await event(redeemed.body.event.id)).chainTx.status).toBe(
          'NOT_SUBMITTED',
        );
        expect(await balance()).toEqual({ total: 1, pending: 1, spendable: 0 });

        jest.restoreAllMocks();
        const later = afterBackoff(at, CHAIN.MAX_SUBMIT_ATTEMPTS + 1);
        await job().runOnce(later);
        await job().runOnce(later);
        const retried = (await allCheckpoints())[2];
        expect(retried).toMatchObject({
          epoch: 2,
          status: ChainStatus.CONFIRMED,
        });
        expect((await event(redeemed.body.event.id)).chainTx.status).toBe(
          'CONFIRMED',
        );
        expect((await event(earned)).chainTx).toMatchObject({
          status: 'CONFIRMED',
          errorCode: null,
        });
        expect(await balance()).toEqual({ total: 1, pending: 0, spendable: 1 });
      });

      it('reports PROVIDER_UNAVAILABLE when the provider is down', async () => {
        const id = await earnOnce();
        jest.spyOn(provider, 'submitTx').mockRejectedValue(new Error('down'));
        stillUnconfirmed();
        const at = windowsLater(ctx.app);
        await job().runOnce(at);
        await exhaust(at);
        expect((await event(id)).chainTx).toMatchObject({
          status: 'NOT_SUBMITTED',
          errorCode: CHAIN_ERROR_CODES.PROVIDER_UNAVAILABLE,
        });
      });

      it('shows requeued earns as failures to admins and merchants until they confirm', async () => {
        await earnOnce();
        await checkpointAndConfirm(ctx.app);
        const failedId = await earnOnce();
        rejectSubmissions();
        const at = windowsLater(ctx.app, 2);
        await job().runOnce(at);
        await exhaust(at);

        const admin = await seedAndLoginAdmin(ctx.http);
        const failures = await ctx.http
          .get(`${API}/admin/chain-failures`)
          .set(bearer(admin));
        expectResponseToMatchContract(failures, 'GET', '/admin/chain-failures');
        expect(failures.body.items.map((e: any) => e.id)).toEqual([failedId]);

        const overview = await ctx.http
          .get(`${API}/merchant/overview`)
          .set(bearer(merchant.token));
        expectResponseToMatchContract(overview, 'GET', '/merchant/overview');
        expect(overview.body.chain).toEqual({
          pending: 0,
          failed: 1,
          confirmed: 1,
        });
        expect(overview.body.pointsIssued).toBe(2);

        const me = await ctx.http
          .get(`${API}/customer/me`)
          .set(CUSTOMER_TOKEN_HEADER, member.customerToken);
        expectResponseToMatchContract(me, 'GET', '/customer/me');
        expect(me.body.recentEvents[0]).toMatchObject({
          id: failedId,
          chainTx: {
            status: 'NOT_SUBMITTED',
            errorCode: CHAIN_ERROR_CODES.TX_REJECTED,
          },
        });
        expect(me.body.memberships[0].membership.balance).toEqual({
          total: 2,
          pending: 1,
          spendable: 1,
        });

        jest.restoreAllMocks();
        const later = afterBackoff(at, CHAIN.MAX_SUBMIT_ATTEMPTS + 1);
        await job().runOnce(later);
        await job().runOnce(later);
        const after = await ctx.http
          .get(`${API}/admin/chain-failures`)
          .set(bearer(admin));
        expect(after.body.items).toEqual([]);
      });
    });
  });

  describe('a chain that is not where this database left it', () => {
    const hashOf = (byte: string) => byte.repeat(64);
    const elsewhere = (epoch: number): CheckpointHeader => ({
      epoch,
      prevHeaderHash: hashOf('1'),
      stateRoot: hashOf('2'),
      eventsRoot: hashOf('3'),
      attestationsRoot: EMPTY_ROOT,
      postedAt: Date.now() - 60_000,
    });
    const chainAt = (header: CheckpointHeader, txHash = hashOf('a')) => {
      sharedFakeChainState.head = { header, txHash };
    };

    it('adopts the chain head and links the next checkpoints to it', async () => {
      const head = elsewhere(3);
      chainAt(head);
      await earnOnce();
      await checkpointAndConfirm(ctx.app);

      const [adopted, ours] = await checkpoints().find({
        order: { epoch: 'ASC' },
      });
      expect(adopted).toMatchObject({
        ...head,
        adopted: true,
        status: ChainStatus.CONFIRMED,
        txHash: hashOf('a'),
      });
      expect(ours).toMatchObject({
        epoch: 4,
        adopted: false,
        prevHeaderHash: headerHash(head),
        status: ChainStatus.CONFIRMED,
      });
      expect(ours.postedAt).toBeGreaterThan(head.postedAt);

      await earnOnce();
      await job().runOnce(windowsLater(ctx.app, 2));
      await job().runOnce(windowsLater(ctx.app, 2));
      const next = await checkpoints().findOneByOrFail({ epoch: 5 });
      expect(next.prevHeaderHash).toBe(headerHash(headerOf(ours)));
      expect(next.status).toBe(ChainStatus.CONFIRMED);
      expect((await proof()).body.verified).toBe(true);
    });

    it('serves no proof while the latest confirmed checkpoint is an adopted one', async () => {
      chainAt(elsewhere(3));
      await earnOnce();
      jest
        .spyOn(provider, 'getTxStatus')
        .mockResolvedValue({ found: false, confirmations: 0 });
      await job().runOnce(windowsLater(ctx.app));
      expect((await proof()).status).toBe(404);
    });

    it('recognises its own checkpoint already on the chain', async () => {
      await earnOnce();
      jest
        .spyOn(provider, 'submitTx')
        .mockRejectedValueOnce(new TxRejectedError('rejected'));
      const at = windowsLater(ctx.app);
      await job().runOnce(at);
      const [cp] = await allCheckpoints();
      chainAt({ ...headerOf(cp), postedAt: cp.postedAt + 5 }, hashOf('b'));

      await job().runOnce(afterBackoff(at));
      await job().runOnce(afterBackoff(at));
      expect(await allCheckpoints()).toEqual([
        expect.objectContaining({
          id: cp.id,
          epoch: 1,
          status: ChainStatus.CONFIRMED,
          txHash: hashOf('b'),
        }),
      ]);
    });

    it('posts a confirmed checkpoint again when a rollback dropped it', async () => {
      chainAt(genesisHeader(0));
      const first = await earnOnce();
      await checkpointAndConfirm(ctx.app);
      const [lost] = await allCheckpoints();
      const dropped = lost.txHash;
      chainAt(genesisHeader(0));

      const second = await earnOnce();
      const at = windowsLater(ctx.app, 2);
      await job().runOnce(at);
      expect(
        await checkpoints().findOneByOrFail({ id: lost.id }),
      ).toMatchObject({
        status: ChainStatus.NOT_SUBMITTED,
        errorCode: CHAIN_ERROR_CODES.ROLLED_BACK,
      });
      expect((await event(first)).chainTx.status).toBe('CONFIRMED');
      expect(await balance()).toEqual({ total: 2, pending: 1, spendable: 1 });

      for (let n = 1; n <= 3; n++) {
        await job().runOnce(afterBackoff(at, n));
      }
      const reposted = await checkpoints().findOneByOrFail({ id: lost.id });
      expect(reposted).toMatchObject({
        epoch: 1,
        status: ChainStatus.CONFIRMED,
      });
      expect(reposted.txHash).not.toBe(dropped);
      expect(reposted.stateRoot).toBe(lost.stateRoot);
      expect((await event(first)).chainTx.txHash).toBe(reposted.txHash);

      const next = await checkpoints().findOneByOrFail({
        epoch: 2,
        status: ChainStatus.CONFIRMED,
      });
      expect(next.prevHeaderHash).toBe(headerHash(headerOf(reposted)));
      expect((await event(second)).chainTx.status).toBe('CONFIRMED');
      expect(await balance()).toEqual({ total: 2, pending: 0, spendable: 2 });
    });

    const holdsWithoutFailing = async (from: Date, earnId: string) => {
      for (let n = 1; n <= CHAIN.MAX_SUBMIT_ATTEMPTS + 1; n++) {
        await job().runOnce(afterBackoff(from, n));
      }
      const held = await checkpoints().findOneByOrFail({ epoch: 2 });
      expect(held).toMatchObject({
        status: ChainStatus.NOT_SUBMITTED,
        errorCode: CHAIN_ERROR_CODES.LEDGER_DIVERGED,
        submitAttempts: 0,
      });
      expect((await event(earnId)).chainTx.status).toBe('NOT_SUBMITTED');
    };

    it('holds, without failing earns, when the chain is behind this database', async () => {
      await earnOnce();
      await checkpointAndConfirm(ctx.app);
      chainAt(elsewhere(0));
      const id = await earnOnce();
      const at = windowsLater(ctx.app, 2);
      await job().runOnce(at);
      await holdsWithoutFailing(at, id);
    });

    it('holds when the chain has a different checkpoint at the same epoch', async () => {
      await earnOnce();
      await checkpointAndConfirm(ctx.app);
      chainAt(elsewhere(1));
      const id = await earnOnce();
      const at = windowsLater(ctx.app, 2);
      await job().runOnce(at);
      await holdsWithoutFailing(at, id);
    });
  });

  describe('GET /customer/me/memberships/{membershipId}/proof', () => {
    it('returns 404 until the membership is in a confirmed checkpoint', async () => {
      await earnOnce();
      const res = await proof();
      expectResponseToMatchContract(
        res,
        'GET',
        '/customer/me/memberships/{membershipId}/proof',
      );
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('proves the confirmed balance against the on-chain root', async () => {
      await earnOnce();
      await earnOnce();
      await checkpointAndConfirm(ctx.app);
      await earnOnce();
      const [cp] = await allCheckpoints();

      const res = await proof();
      expectResponseToMatchContract(
        res,
        'GET',
        '/customer/me/memberships/{membershipId}/proof',
      );
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        membershipId: member.membership.id,
        checkpoint: {
          epoch: 1,
          txHash: cp.txHash,
          stateRoot: cp.stateRoot,
          eventsRoot: cp.eventsRoot,
        },
        membership: { value: { balance: 2 } },
        verified: true,
      });
      expect(res.body.checkpoint.explorerUrl).toContain(cp.txHash);
      expect(verifyMembership(cp.stateRoot, res.body)).toBe(true);
      expect(JSON.stringify(res.body)).not.toContain('Chebet');
    });

    it('reports verified false when the chain cannot be read', async () => {
      await earnOnce();
      await checkpointAndConfirm(ctx.app);
      jest
        .spyOn(provider, 'getInlineDatums')
        .mockRejectedValue(new Error('down'));
      const res = await proof();
      expect(res.status).toBe(200);
      expect(res.body.verified).toBe(false);
    });

    it("returns 404 for another customer's membership", async () => {
      await earnOnce();
      await checkpointAndConfirm(ctx.app);
      const other = await joinCustomer(ctx.http, campaign.joinCode, 'Otieno');
      const res = await proof(member.membership.id, other.customerToken);
      expect(res.status).toBe(404);
    });

    it('returns 401 without a customer token', async () => {
      const res = await ctx.http.get(
        `${API}/customer/me/memberships/${member.membership.id}/proof`,
      );
      expect(res.status).toBe(401);
    });
  });
});
