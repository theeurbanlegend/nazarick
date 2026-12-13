import { Inject, Injectable, Logger } from '@nestjs/common';
import { keyOf } from 'nazarick-off-chain/points';
import { DataSource, EntityManager, In, IsNull, MoreThan } from 'typeorm';
import {
  BATCH,
  BLOCKCHAIN_PROVIDER,
  CHAIN,
  CHAIN_ANCHOR,
  CHAIN_ERROR_CODES,
} from '../../common/constants';
import {
  BlockchainProvider,
  TxRejectedError,
} from '../../common/clients/chain/blockchain-provider.interface';
import {
  BatchAction,
  BuiltBatch,
  ChainAnchor,
} from '../../common/clients/chain/chain-anchor.interface';
import { ChainStatus, EventType } from '../../common/types/enums';
import { AppConfig } from '../../config/app-config.service';
import {
  ChainBatch,
  ChainTransaction,
  Membership,
} from '../../database/entities';
import {
  ChainBatchRepository,
  ChainTransactionRepository,
} from '../../database/repositories';
import { LedgerAnchoring } from './ledger-anchoring';
import { PositionKeys } from './position-keys';

class SubmitTimeoutError extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new SubmitTimeoutError()), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

const IN_FLIGHT = [ChainStatus.NOT_SUBMITTED, ChainStatus.PENDING];

/** A membership with something for the chain: queued events, a position to create, or both. */
interface Waiting {
  membershipId: string;
  customerId: string;
  campaignId: string;
  delta: bigint;
  eventIds: string[];
  since: Date;
}

/**
 * Records the ledger on Cardano in batch transactions of the points token
 * (cardano/spec/loyalty-points.md §4.1). Events and new memberships wait in a
 * queue; a batch goes out when enough positions are waiting to fill a
 * transaction or the oldest has waited long enough. One batch is in flight at
 * a time, because the next one is planned from the positions the chain holds.
 */
@Injectable()
export class BatchAnchoringService extends LedgerAnchoring {
  private readonly logger = new Logger(BatchAnchoringService.name);
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    @Inject(CHAIN_ANCHOR) private readonly anchor: ChainAnchor,
    @Inject(BLOCKCHAIN_PROVIDER) private readonly provider: BlockchainProvider,
    private readonly batches: ChainBatchRepository,
    private readonly chainTxs: ChainTransactionRepository,
    private readonly keys: PositionKeys,
    private readonly dataSource: DataSource,
    private readonly config: AppConfig,
  ) {
    super();
  }

  runOnce(now = new Date()): Promise<void> {
    return this.enqueue(async () => {
      await this.advanceInFlight(now);
      if (await this.inFlight()) return;
      if (await this.awaitingRollback(now)) return;
      const waiting = await this.waiting();
      if (this.dueInMs(waiting, now) === 0) await this.send(waiting, now);
    });
  }

  commitNow(now = new Date()): Promise<void> {
    return this.enqueue(async () => {
      if (await this.inFlight()) return;
      await this.send(await this.waiting(), now);
    });
  }

  confirmingRetryAfter(
    _businessId: string,
    membershipId: string,
    now = new Date(),
  ): Promise<number> {
    return this.enqueue(async () => {
      const estimate = BATCH.CONFIRM_ESTIMATE_SECONDS;
      const queuedEarns = await this.chainTxs
        .createQueryBuilder('ct')
        .innerJoin('ct.loyaltyEvent', 'e')
        .where('e.membershipId = :membershipId', { membershipId })
        .andWhere('e.type = :earn', { earn: EventType.EARN })
        .andWhere('ct.status = :queued', { queued: ChainStatus.NOT_SUBMITTED })
        .andWhere('ct.batchId IS NULL')
        .getCount();
      // Its points ride the batch already in flight.
      if (queuedEarns === 0) return estimate;
      const dueInSeconds = Math.ceil(
        this.dueInMs(await this.waiting(), now) / 1000,
      );
      const ahead = (await this.inFlight()) ? 2 : 1;
      return dueInSeconds + ahead * estimate;
    });
  }

  // Builds, submissions and status changes all run here, one at a time in
  // arrival order, so two callers can never build from the same queue.
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private inFlight(): Promise<ChainBatch | null> {
    return this.batches.findOne({ where: { status: In(IN_FLIGHT) } });
  }

  // Oldest first. Events the chain refused (LEDGER_DIVERGED) stay out until
  // someone has looked at them.
  private async waiting(): Promise<Waiting[]> {
    const rows: {
      id: string;
      customer_id: string;
      campaign_id: string;
      delta: string | null;
      event_ids: string[] | null;
      since: Date;
    }[] = await this.dataSource.query(
      `SELECT m.id, m.customer_id, m.campaign_id, q.delta, q.event_ids,
              LEAST(q.oldest, CASE WHEN m.position_confirmed_at IS NULL THEN m.joined_at END) AS since
       FROM memberships m
       LEFT JOIN (
         SELECT e.membership_id,
                SUM(e.points_delta) AS delta,
                array_agg(e.id ORDER BY e.created_at, e.id) AS event_ids,
                MIN(ct.created_at) AS oldest
         FROM chain_transactions ct
         JOIN loyalty_events e ON e.id = ct.loyalty_event_id
         WHERE ct.status = $1 AND ct.batch_id IS NULL AND ct.checkpoint_id IS NULL
           AND ct.error_code IS DISTINCT FROM $2
         GROUP BY e.membership_id
       ) q ON q.membership_id = m.id
       WHERE q.membership_id IS NOT NULL
          OR (m.position_confirmed_at IS NULL AND m.position_batch_id IS NULL)
       ORDER BY since, m.id`,
      [ChainStatus.NOT_SUBMITTED, CHAIN_ERROR_CODES.LEDGER_DIVERGED],
    );
    return rows.map((r) => ({
      membershipId: r.id,
      customerId: r.customer_id,
      campaignId: r.campaign_id,
      delta: BigInt(r.delta ?? 0),
      eventIds: r.event_ids ?? [],
      since: r.since,
    }));
  }

  /** Milliseconds until the queue is due; 0 when it is due now, Infinity when it is empty. */
  private dueInMs(waiting: Waiting[], now: Date): number {
    if (waiting.length === 0) return Infinity;
    if (waiting.length >= this.config.get('BATCH_MAX_ACTIONS')) return 0;
    const maxAgeMs = this.config.get('BATCH_MAX_AGE_MINUTES') * BATCH.MINUTE_MS;
    return Math.max(0, waiting[0].since.getTime() + maxAgeMs - now.getTime());
  }

  private async send(waiting: Waiting[], now: Date): Promise<void> {
    const taken = waiting.slice(0, this.config.get('BATCH_MAX_ACTIONS'));
    if (taken.length === 0) return;
    const actions: (BatchAction & { membershipId: string })[] = taken.map(
      (w) => ({
        ...this.keys.of(w),
        delta: w.delta,
        eventIds: w.eventIds,
        membershipId: w.membershipId,
      }),
    );
    let built: BuiltBatch;
    try {
      built = await this.anchor.buildBatchTx(actions, taken.length);
    } catch (error) {
      this.logger.warn(`Building a batch failed: ${String(error)}`);
      return;
    }
    const batch = await this.dataSource.transaction((tx) =>
      this.record(tx, actions, built, now),
    );
    if (batch) await this.submit(batch, now);
  }

  // Assigns what the plan sends to a new batch, and settles the rest: events
  // whose position ends unchanged are confirmed without a transaction, events
  // the chain cannot take are set aside, deferred ones stay queued.
  private async record(
    tx: EntityManager,
    actions: (BatchAction & { membershipId: string })[],
    { tx: built, plan }: BuiltBatch,
    now: Date,
  ): Promise<ChainBatch | null> {
    const sent = [...plan.joins, ...plan.changes];
    const sentKeys = new Set(sent.map(keyOf));
    const deferred = new Set(plan.deferred);
    const refused = plan.rejected.flatMap((r) => r.eventIds);

    if (refused.length > 0) {
      this.logger.error(
        `The chain holds fewer points than ${refused.length} queued events need: held until someone looks`,
      );
      await tx.update(
        ChainTransaction,
        { loyaltyEventId: In(refused) },
        { errorCode: CHAIN_ERROR_CODES.LEDGER_DIVERGED },
      );
    }
    if (plan.unchanged.length > 0) {
      await tx.update(
        ChainTransaction,
        { loyaltyEventId: In(plan.unchanged) },
        { status: ChainStatus.CONFIRMED, confirmedAt: now, errorCode: null },
      );
    }
    // A waiting membership the plan neither sends nor defers already has its
    // position on the chain.
    const positioned = actions
      .filter(
        (a) =>
          !sentKeys.has(keyOf(a)) &&
          !a.eventIds.some((id) => deferred.has(id) || refused.includes(id)),
      )
      .map((a) => a.membershipId);
    if (positioned.length > 0) {
      await tx.update(
        Membership,
        { id: In(positioned), positionConfirmedAt: IsNull() },
        { positionConfirmedAt: now },
      );
    }
    if (!built) return null;

    const batch = await tx.save(
      tx.create(ChainBatch, {
        network: this.config.get('CARDANO_NETWORK'),
        status: ChainStatus.NOT_SUBMITTED,
        actions: sent.length,
        txCbor: built.txCbor,
        builtTxHash: built.txHash,
        expiresAt: new Date(built.expiresAt),
      }),
    );
    const eventIds = sent.flatMap((s) => s.eventIds);
    if (eventIds.length > 0) {
      await tx.update(
        ChainTransaction,
        { loyaltyEventId: In(eventIds) },
        { batchId: batch.id },
      );
    }
    await tx.update(
      Membership,
      {
        id: In(
          actions
            .filter((a) => sentKeys.has(keyOf(a)))
            .map((a) => a.membershipId),
        ),
        positionConfirmedAt: IsNull(),
      },
      { positionBatchId: batch.id },
    );
    return batch;
  }

  private async advanceInFlight(now: Date): Promise<void> {
    const batch = await this.inFlight();
    if (!batch) return;
    if (batch.status === ChainStatus.PENDING) {
      return this.checkConfirmation(batch, now);
    }
    const due =
      !batch.lastAttemptAt ||
      batch.lastAttemptAt.getTime() < now.getTime() - CHAIN.RETRY_BACKOFF_MS;
    if (due) await this.submit(batch, now);
  }

  private expired(batch: ChainBatch, now: Date): boolean {
    return now.getTime() > batch.expiresAt.getTime() + BATCH.EXPIRY_GRACE_MS;
  }

  private async submit(batch: ChainBatch, now: Date): Promise<void> {
    batch.submitAttempts += 1;
    batch.lastAttemptAt = now;
    await this.batches.update(
      { id: batch.id },
      { submitAttempts: batch.submitAttempts, lastAttemptAt: now },
    );
    try {
      // An earlier attempt may have reached the chain even though we never
      // saw the answer.
      if (batch.submitAttempts > 1) {
        const status = await this.provider.getTxStatus(batch.builtTxHash);
        if (status.found) return await this.markSubmitted(batch, now);
      }
      if (this.expired(batch, now)) {
        return await this.release(
          batch,
          batch.errorCode ?? CHAIN_ERROR_CODES.CONFIRMATION_TIMEOUT,
        );
      }
      if (!batch.txCbor || now.getTime() >= batch.expiresAt.getTime()) return;
      await withTimeout(
        this.provider.submitTx(batch.txCbor),
        CHAIN.SUBMIT_TIMEOUT_MS,
      );
      await this.markSubmitted(batch, now);
    } catch (error) {
      await this.recordFailedAttempt(batch, error);
    }
  }

  // A refusal on the first attempt is final: nothing was sent before it, so
  // the events can go straight back in the queue. After an attempt with an
  // unknown outcome, a refusal may only mean the transaction is already on its
  // way, so submitting stops and the batch waits for its outcome or its expiry.
  private async recordFailedAttempt(
    batch: ChainBatch,
    error: unknown,
  ): Promise<void> {
    const rejected = error instanceof TxRejectedError;
    const errorCode = rejected
      ? CHAIN_ERROR_CODES.TX_REJECTED
      : CHAIN_ERROR_CODES.PROVIDER_UNAVAILABLE;
    this.logger.warn(
      `Batch ${batch.id} attempt ${batch.submitAttempts} failed: ${errorCode}`,
    );
    if (rejected && batch.submitAttempts === 1) {
      return this.release(batch, errorCode);
    }
    await this.batches.update(
      { id: batch.id },
      { errorCode, ...(rejected ? { txCbor: null } : {}) },
    );
  }

  private async markSubmitted(batch: ChainBatch, now: Date): Promise<void> {
    const txHash = batch.builtTxHash;
    await this.dataSource.transaction(async (tx) => {
      await tx.update(
        ChainBatch,
        { id: batch.id, status: ChainStatus.NOT_SUBMITTED },
        {
          status: ChainStatus.PENDING,
          txHash,
          submittedAt: now,
          errorCode: null,
        },
      );
      await tx.update(
        ChainTransaction,
        { batchId: batch.id },
        {
          status: ChainStatus.PENDING,
          txHash,
          submittedAt: now,
          errorCode: null,
        },
      );
    });
  }

  private async checkConfirmation(batch: ChainBatch, now: Date): Promise<void> {
    try {
      const status = await this.provider.getTxStatus(batch.builtTxHash);
      if (status.found && status.confirmations >= CHAIN.CONFIRMATION_DEPTH) {
        return await this.confirm(batch, now);
      }
      if (!status.found && this.expired(batch, now)) {
        await this.release(batch, CHAIN_ERROR_CODES.CONFIRMATION_TIMEOUT);
      }
    } catch (error) {
      this.logger.warn(
        `Status check for batch ${batch.id} failed: ${String(error)}`,
      );
    }
  }

  private async confirm(batch: ChainBatch, now: Date): Promise<void> {
    await this.dataSource.transaction(async (tx) => {
      await tx.update(
        ChainBatch,
        { id: batch.id },
        { status: ChainStatus.CONFIRMED, confirmedAt: now, errorCode: null },
      );
      await tx.update(
        ChainTransaction,
        { batchId: batch.id },
        { status: ChainStatus.CONFIRMED, confirmedAt: now, errorCode: null },
      );
      await tx.update(
        Membership,
        { positionBatchId: batch.id },
        { positionConfirmedAt: now },
      );
    });
  }

  // The transaction can no longer land, so nothing it carried is on the
  // chain. All its events, earns included, go back in the queue with the
  // error code, which stays visible until they confirm; the next batch is
  // planned from what the chain holds then.
  private async release(batch: ChainBatch, errorCode: string): Promise<void> {
    this.logger.error(
      `Batch ${batch.id} (${batch.builtTxHash}) did not land (${errorCode}); its events go back in the queue`,
    );
    await this.dataSource.transaction(async (tx) => {
      await tx.update(
        ChainBatch,
        { id: batch.id },
        { status: ChainStatus.FAILED, errorCode, txCbor: null },
      );
      await tx.update(
        ChainTransaction,
        { batchId: batch.id },
        {
          status: ChainStatus.NOT_SUBMITTED,
          batchId: null,
          txHash: null,
          submittedAt: null,
          confirmedAt: null,
          errorCode,
        },
      );
      await tx.update(
        Membership,
        { positionBatchId: batch.id },
        { positionBatchId: null, positionConfirmedAt: null },
      );
    });
  }

  // A batch confirmed at our depth can still be rolled back off the chain.
  // Nodes put such a transaction back in their mempool, so it normally lands
  // again by itself: nothing new is built while it is missing, or both could
  // land. Once its validity has passed without it, it is posted again as a
  // new batch.
  private async awaitingRollback(now: Date): Promise<boolean> {
    const recent = await this.batches.findOne({
      where: {
        status: ChainStatus.CONFIRMED,
        confirmedAt: MoreThan(
          new Date(now.getTime() - BATCH.ROLLBACK_WATCH_MS),
        ),
      },
      order: { confirmedAt: 'DESC' },
    });
    if (!recent) return false;
    try {
      const status = await this.provider.getTxStatus(recent.builtTxHash);
      if (status.found) return false;
    } catch {
      return false;
    }
    if (!this.expired(recent, now)) {
      this.logger.warn(
        `Batch ${recent.id} (${recent.builtTxHash}) is missing from the chain: waiting for it to land again`,
      );
      return true;
    }
    await this.release(recent, CHAIN_ERROR_CODES.ROLLED_BACK);
    return false;
  }
}
