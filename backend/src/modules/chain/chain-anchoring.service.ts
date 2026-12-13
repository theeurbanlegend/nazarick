import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  buildEventsTree,
  buildStateTree,
  EMPTY_ROOT,
  headerHash,
} from 'nazarick-off-chain/ledger';
import { DataSource, EntityManager, In, IsNull, Not } from 'typeorm';
import {
  BLOCKCHAIN_PROVIDER,
  CHAIN,
  CHAIN_ANCHOR,
  CHAIN_ERROR_CODES,
  CHECKPOINT,
} from '../../common/constants';
import {
  BlockchainProvider,
  TxRejectedError,
} from '../../common/clients/chain/blockchain-provider.interface';
import {
  ChainAnchor,
  ChainHead,
  CheckpointHeader,
} from '../../common/clients/chain/chain-anchor.interface';
import { ChainStatus, EventType } from '../../common/types/enums';
import { ChainTransaction, Checkpoint } from '../../database/entities';
import {
  ChainTransactionRepository,
  CheckpointRepository,
} from '../../database/repositories';
import { AppConfig } from '../../config/app-config.service';
import { LedgerService } from '../ledger/ledger.service';
import { LedgerAnchoring } from './ledger-anchoring';

class SubmitTimeoutError extends Error {}

/** The chain and this database disagree about the ledger's history. */
export class LedgerDivergedError extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new SubmitTimeoutError()), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

export function headerOf(cp: Checkpoint): CheckpointHeader {
  return {
    epoch: cp.epoch,
    prevHeaderHash: cp.prevHeaderHash,
    stateRoot: cp.stateRoot,
    eventsRoot: cp.eventsRoot,
    attestationsRoot: cp.attestationsRoot,
    postedAt: cp.postedAt,
  };
}

// The same checkpoint, whatever posted_at its transaction was built with.
function sameCheckpoint(a: CheckpointHeader, b: CheckpointHeader): boolean {
  return (
    a.epoch === b.epoch &&
    a.prevHeaderHash === b.prevHeaderHash &&
    a.stateRoot === b.stateRoot &&
    a.eventsRoot === b.eventsRoot &&
    a.attestationsRoot === b.attestationsRoot
  );
}

const IN_FLIGHT = [ChainStatus.NOT_SUBMITTED, ChainStatus.PENDING];

type BuildOutcome =
  | { kind: 'built' }
  // A transaction for this checkpoint is already on the chain.
  | { kind: 'landed'; txHash: string }
  // A rolled-back checkpoint has to go first; this one was set aside.
  | { kind: 'superseded' };

/**
 * Commits the off-chain ledger to Cardano one checkpoint at a time
 * (cardano/spec/ledger-checkpoints.md). Events wait until their checkpoint
 * window ends, or until a redemption asks for an express checkpoint; each
 * checkpoint spends the previous state UTxO, so the next one is only built
 * once the one in flight has confirmed or failed.
 */
@Injectable()
export class ChainAnchoringService extends LedgerAnchoring {
  private readonly logger = new Logger(ChainAnchoringService.name);
  private queue: Promise<unknown> = Promise.resolve();
  private readonly expressWanted = new Set<string>();

  constructor(
    @Inject(CHAIN_ANCHOR) private readonly anchor: ChainAnchor,
    @Inject(BLOCKCHAIN_PROVIDER) private readonly provider: BlockchainProvider,
    private readonly checkpoints: CheckpointRepository,
    private readonly chainTxs: ChainTransactionRepository,
    private readonly ledger: LedgerService,
    private readonly dataSource: DataSource,
    private readonly config: AppConfig,
  ) {
    super();
  }

  /** One job tick: move the checkpoint in flight along, then commit the next one if it is due. */
  runOnce(now = new Date()): Promise<void> {
    return this.enqueue(async () => {
      await this.advanceInFlight(now);
      await this.commitIfDue(now);
    });
  }

  /** Commits whatever is waiting right away, unless a checkpoint is already in flight. */
  commitNow(now = new Date()): Promise<void> {
    return this.enqueue(async () => {
      if (!(await this.inFlight())) await this.commit(now, []);
    });
  }

  /**
   * A redemption needs this membership's pending points: get them into a
   * checkpoint as soon as the shop's allowance permits, and say how long the
   * client should wait before trying again.
   */
  requestExpress(
    businessId: string,
    membershipId: string,
    now = new Date(),
  ): Promise<number> {
    return this.enqueue(async () => {
      const inFlight = await this.inFlight();
      if ((await this.waitingEarns(membershipId)) === 0) {
        return CHECKPOINT.EXPRESS_RETRY_AFTER_SECONDS;
      }
      if (!this.expressWanted.has(businessId)) {
        const used = await this.expressUsedThisMonth(businessId, now);
        if (used >= this.config.get('EXPRESS_CHECKPOINTS_PER_MONTH')) {
          return this.secondsToNextWindow(now);
        }
        this.expressWanted.add(businessId);
      }
      if (inFlight) return 2 * CHECKPOINT.EXPRESS_RETRY_AFTER_SECONDS;
      await this.commit(now, this.takeExpressWanted());
      return CHECKPOINT.EXPRESS_RETRY_AFTER_SECONDS;
    });
  }

  confirmingRetryAfter(
    businessId: string,
    membershipId: string,
    now = new Date(),
  ): Promise<number> {
    return this.requestExpress(businessId, membershipId, now);
  }

  secondsToNextWindow(now = new Date()): number {
    const windowMs = this.windowMs();
    const next = (Math.floor(now.getTime() / windowMs) + 1) * windowMs;
    return Math.max(1, Math.ceil((next - now.getTime()) / 1000));
  }

  // Builds, submissions and status changes all run here, one at a time in
  // arrival order, so two callers can never build the same epoch.
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private windowMs(): number {
    return this.config.get('CHECKPOINT_WINDOW_MINUTES') * CHECKPOINT.MINUTE_MS;
  }

  private inFlight(): Promise<Checkpoint | null> {
    return this.checkpoints.findOne({ where: { status: In(IN_FLIGHT) } });
  }

  private takeExpressWanted(): string[] {
    const ids = [...this.expressWanted];
    this.expressWanted.clear();
    return ids;
  }

  private waitingEarns(membershipId: string): Promise<number> {
    return this.chainTxs
      .createQueryBuilder('ct')
      .innerJoin('ct.loyaltyEvent', 'e')
      .where('e.membershipId = :membershipId', { membershipId })
      .andWhere('e.type = :earn', { earn: EventType.EARN })
      .andWhere('ct.status = :waiting', { waiting: ChainStatus.NOT_SUBMITTED })
      .andWhere('ct.checkpointId IS NULL')
      .getCount();
  }

  private expressUsedThisMonth(businessId: string, now: Date): Promise<number> {
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    );
    return this.checkpoints
      .createQueryBuilder('cp')
      .where(':businessId = ANY(cp.expressBusinessIds)', { businessId })
      .andWhere('cp.createdAt >= :monthStart', { monthStart })
      .andWhere('cp.status <> :failed', { failed: ChainStatus.FAILED })
      .getCount();
  }

  private async advanceInFlight(now: Date): Promise<void> {
    const cp = await this.inFlight();
    if (!cp) return;
    if (cp.status === ChainStatus.PENDING)
      return this.checkConfirmation(cp, now);
    const due =
      !cp.lastAttemptAt ||
      cp.lastAttemptAt.getTime() < now.getTime() - CHAIN.RETRY_BACKOFF_MS;
    if (due) await this.submit(cp, now);
  }

  private async commitIfDue(now: Date): Promise<void> {
    if (await this.inFlight()) return;
    const oldest = await this.chainTxs.findOne({
      where: { status: ChainStatus.NOT_SUBMITTED, checkpointId: IsNull() },
      order: { createdAt: 'ASC' },
    });
    if (!oldest) {
      this.expressWanted.clear();
      return;
    }
    const windowMs = this.windowMs();
    const windowEnded =
      Math.floor(now.getTime() / windowMs) >
      Math.floor(oldest.createdAt.getTime() / windowMs);
    if (this.expressWanted.size > 0 || windowEnded) {
      await this.commit(now, this.takeExpressWanted());
    }
  }

  private lastConfirmed(manager: EntityManager): Promise<Checkpoint | null> {
    return manager.findOne(Checkpoint, {
      where: { status: ChainStatus.CONFIRMED },
      order: { epoch: 'DESC' },
    });
  }

  private async previousHeader(
    manager: EntityManager,
  ): Promise<CheckpointHeader> {
    const last = await this.lastConfirmed(manager);
    return last ? headerOf(last) : this.anchor.genesisHeader();
  }

  private async commit(now: Date, expressBusinessIds: string[]): Promise<void> {
    const cp = await this.dataSource.transaction(async (tx) => {
      const waiting = await tx.find(ChainTransaction, {
        where: { status: ChainStatus.NOT_SUBMITTED, checkpointId: IsNull() },
        relations: { loyaltyEvent: true },
      });
      if (waiting.length === 0) return null;
      const prev = await this.previousHeader(tx);
      const events = await buildEventsTree(
        waiting.map(({ loyaltyEvent: e }) => ({
          eventId: e!.id,
          type: e!.type,
          membershipId: e!.membershipId,
          pointsDelta: e!.pointsDelta,
        })),
      );
      const created = await tx.save(
        tx.create(Checkpoint, {
          epoch: prev.epoch + 1,
          prevHeaderHash: headerHash(prev),
          stateRoot: EMPTY_ROOT,
          eventsRoot: events.root,
          attestationsRoot: EMPTY_ROOT,
          postedAt: Math.max(now.getTime(), prev.postedAt + 1),
          express: expressBusinessIds.length > 0,
          expressBusinessIds,
          network: this.config.get('CARDANO_NETWORK'),
          status: ChainStatus.NOT_SUBMITTED,
        }),
      );
      await tx.update(
        ChainTransaction,
        { id: In(waiting.map((ct) => ct.id)) },
        { checkpointId: created.id },
      );
      const state = await buildStateTree(
        await this.ledger.checkpointBalances(created.epoch, created.id, tx),
      );
      created.stateRoot = state.root;
      await tx.update(
        Checkpoint,
        { id: created.id },
        { stateRoot: state.root },
      );
      return created;
    });
    if (cp) await this.submit(cp, now);
  }

  private async submit(cp: Checkpoint, now: Date): Promise<void> {
    cp.submitAttempts += 1;
    cp.lastAttemptAt = now;
    await this.checkpoints.update(
      { id: cp.id },
      { submitAttempts: cp.submitAttempts, lastAttemptAt: now },
    );
    try {
      // A previous attempt may have reached the chain even though we never saw
      // the answer; a rebuilt transaction would then be refused as a double spend.
      if (cp.builtTxHash) {
        const status = await this.provider.getTxStatus(cp.builtTxHash);
        if (status.found)
          return await this.markSubmitted(cp, cp.builtTxHash, now);
      }
      if (!cp.txCbor) {
        const outcome = await this.build(cp, now);
        if (outcome.kind === 'landed') {
          return await this.markSubmitted(cp, outcome.txHash, now);
        }
        if (outcome.kind === 'superseded') return;
      }
      const { txHash } = await withTimeout(
        this.provider.submitTx(cp.txCbor!),
        CHAIN.SUBMIT_TIMEOUT_MS,
      );
      await this.markSubmitted(cp, txHash, now);
    } catch (error) {
      if (error instanceof LedgerDivergedError) {
        return this.holdDiverged(cp, error);
      }
      await this.recordFailedAttempt(cp, error, now);
    }
  }

  // Same epoch, events and roots; only posted_at moves, because it has to fall
  // inside the new transaction's validity range.
  private async build(cp: Checkpoint, now: Date): Promise<BuildOutcome> {
    const head = await this.anchor.chainHead();
    if (head) {
      if (sameCheckpoint(head.header, headerOf(cp))) {
        return { kind: 'landed', txHash: head.txHash };
      }
      if ((await this.followChain(cp, head)) === 'rolled-back') {
        return { kind: 'superseded' };
      }
    }
    const prev = await this.previousHeader(this.dataSource.manager);
    cp.postedAt = Math.max(now.getTime(), prev.postedAt + 1);
    const built = await this.anchor.buildCheckpointTx(headerOf(cp));
    cp.txCbor = built.txCbor;
    cp.builtTxHash = built.txHash;
    await this.checkpoints.update(
      { id: cp.id },
      { postedAt: cp.postedAt, txCbor: cp.txCbor, builtTxHash: cp.builtTxHash },
    );
    return { kind: 'built' };
  }

  // The chain, not this database, decides which checkpoint comes next. When
  // the chain is ahead (a lost or restored database, or a new instance on an
  // existing ledger), its head is recorded as an adopted checkpoint and this
  // one is renumbered to follow it. Its roots stay valid, because the adopted
  // checkpoint carries no events here. When the chain lost our latest
  // checkpoint to a rollback, that one is posted again first. Otherwise, when
  // the chain is behind or disagrees, nothing is built until someone looks.
  private async followChain(
    cp: Checkpoint,
    head: ChainHead,
  ): Promise<'in-step' | 'adopted' | 'rolled-back'> {
    const last = await this.lastConfirmed(this.dataSource.manager);
    const local = last ? headerOf(last) : await this.anchor.genesisHeader();
    const { header } = head;
    if (
      header.epoch === local.epoch &&
      headerHash(header) === headerHash(local)
    ) {
      return 'in-step';
    }
    if (
      last &&
      !last.adopted &&
      header.epoch === last.epoch - 1 &&
      last.prevHeaderHash === headerHash(header)
    ) {
      await this.repostRolledBack(last, cp);
      return 'rolled-back';
    }
    if (header.epoch <= local.epoch) {
      throw new LedgerDivergedError(
        `The chain holds checkpoint ${header.epoch} (${headerHash(header)}), ` +
          `this database confirmed ${local.epoch} (${headerHash(local)})`,
      );
    }
    this.logger.warn(
      `The chain is ahead of this database: adopting checkpoint ${header.epoch} (${head.txHash})`,
    );
    cp.epoch = header.epoch + 1;
    cp.prevHeaderHash = headerHash(header);
    await this.dataSource.transaction(async (tx) => {
      await tx.update(
        Checkpoint,
        { id: cp.id },
        { epoch: cp.epoch, prevHeaderHash: cp.prevHeaderHash },
      );
      await tx.save(
        tx.create(Checkpoint, {
          ...header,
          adopted: true,
          express: false,
          expressBusinessIds: [],
          network: this.config.get('CARDANO_NETWORK'),
          status: ChainStatus.CONFIRMED,
          txHash: head.txHash,
          confirmedAt: new Date(),
        }),
      );
    });
    return 'adopted';
  }

  // The chain dropped `lost`, which was confirmed at our depth: it goes back to
  // NOT_SUBMITTED, to be posted again with the same epoch and roots. Its events
  // stay confirmed. `waiting` was built on top of it, so it is set aside and its
  // events return to the queue. If the old transaction lands after all, it
  // shows up as the chain head and is recognised there.
  private async repostRolledBack(
    lost: Checkpoint,
    waiting: Checkpoint,
  ): Promise<void> {
    const errorCode = CHAIN_ERROR_CODES.ROLLED_BACK;
    this.logger.error(
      `Checkpoint ${lost.epoch} (${lost.txHash}) was rolled back off the chain: posting it again`,
    );
    await this.dataSource.transaction(async (tx) => {
      await tx.update(
        Checkpoint,
        { id: waiting.id },
        { status: ChainStatus.FAILED, errorCode },
      );
      await this.releaseEvents(tx, waiting.id, errorCode);
      await tx.update(
        Checkpoint,
        { id: lost.id },
        {
          status: ChainStatus.NOT_SUBMITTED,
          txHash: null,
          txCbor: null,
          builtTxHash: null,
          submittedAt: null,
          confirmedAt: null,
          submitAttempts: 0,
          lastAttemptAt: null,
          errorCode,
        },
      );
    });
  }

  // Not the transaction's fault, so it does not count as an attempt: retrying
  // cannot help, and giving up would only requeue the events into a checkpoint
  // that diverges the same way.
  private async holdDiverged(
    cp: Checkpoint,
    error: LedgerDivergedError,
  ): Promise<void> {
    this.logger.error(`Checkpoint ${cp.epoch} held: ${error.message}`);
    cp.submitAttempts -= 1;
    await this.checkpoints.update(
      { id: cp.id },
      {
        submitAttempts: cp.submitAttempts,
        errorCode: CHAIN_ERROR_CODES.LEDGER_DIVERGED,
      },
    );
  }

  private async markSubmitted(
    cp: Checkpoint,
    txHash: string,
    now: Date,
  ): Promise<void> {
    await this.dataSource.transaction(async (tx) => {
      await tx.update(
        Checkpoint,
        { id: cp.id, status: ChainStatus.NOT_SUBMITTED },
        {
          status: ChainStatus.PENDING,
          txHash,
          submittedAt: now,
          errorCode: null,
        },
      );
      await tx.update(
        ChainTransaction,
        { checkpointId: cp.id, status: Not(ChainStatus.CONFIRMED) },
        {
          status: ChainStatus.PENDING,
          txHash,
          submittedAt: now,
          errorCode: null,
        },
      );
      // A checkpoint posted again after a rollback keeps its events confirmed:
      // their points may already be spent, and the roots it commits are the same.
      await tx.update(
        ChainTransaction,
        { checkpointId: cp.id, status: ChainStatus.CONFIRMED },
        { txHash, submittedAt: now },
      );
    });
  }

  private async recordFailedAttempt(
    cp: Checkpoint,
    error: unknown,
    now: Date,
  ): Promise<void> {
    const rejected = error instanceof TxRejectedError;
    const errorCode = rejected
      ? CHAIN_ERROR_CODES.TX_REJECTED
      : CHAIN_ERROR_CODES.PROVIDER_UNAVAILABLE;
    this.logger.warn(
      `Checkpoint ${cp.epoch} attempt ${cp.submitAttempts} failed: ${errorCode}`,
    );
    if (cp.submitAttempts >= CHAIN.MAX_SUBMIT_ATTEMPTS) {
      return this.fail(cp, errorCode, now);
    }
    await this.checkpoints.update(
      { id: cp.id },
      { errorCode, ...(rejected ? { txCbor: null, builtTxHash: null } : {}) },
    );
  }

  private async checkConfirmation(cp: Checkpoint, now: Date): Promise<void> {
    try {
      const status = await this.provider.getTxStatus(cp.txHash!);
      if (status.found && status.confirmations >= CHAIN.CONFIRMATION_DEPTH) {
        return await this.confirm(cp, now);
      }
      const timedOut =
        cp.submittedAt &&
        now.getTime() - cp.submittedAt.getTime() > CHAIN.PENDING_TIMEOUT_MS;
      if (timedOut) await this.resubmitLater(cp, now);
    } catch (error) {
      this.logger.warn(
        `Status check for checkpoint ${cp.epoch} failed: ${String(error)}`,
      );
    }
  }

  private async confirm(cp: Checkpoint, now: Date): Promise<void> {
    await this.dataSource.transaction(async (tx) => {
      await tx.update(
        Checkpoint,
        { id: cp.id, status: ChainStatus.PENDING },
        { status: ChainStatus.CONFIRMED, confirmedAt: now, errorCode: null },
      );
      await tx.update(
        ChainTransaction,
        { checkpointId: cp.id },
        { status: ChainStatus.CONFIRMED, confirmedAt: now, errorCode: null },
      );
    });
  }

  // The transaction never showed up: rebuild it with the same epoch. The old
  // hash is kept so a late landing is still recognised before resubmitting.
  private async resubmitLater(cp: Checkpoint, now: Date): Promise<void> {
    const errorCode = CHAIN_ERROR_CODES.CONFIRMATION_TIMEOUT;
    if (cp.submitAttempts >= CHAIN.MAX_SUBMIT_ATTEMPTS) {
      return this.fail(cp, errorCode, now);
    }
    await this.dataSource.transaction(async (tx) => {
      await tx.update(
        Checkpoint,
        { id: cp.id, status: ChainStatus.PENDING },
        {
          status: ChainStatus.NOT_SUBMITTED,
          txHash: null,
          submittedAt: null,
          txCbor: null,
          errorCode,
        },
      );
      await tx.update(
        ChainTransaction,
        { checkpointId: cp.id },
        { status: ChainStatus.NOT_SUBMITTED, txHash: null, submittedAt: null },
      );
    });
  }

  // Giving up frees the epoch. A checkpoint never fails because of its events
  // (the validator does not read the roots), so all of them, earns included,
  // go back in the queue for a later checkpoint, keeping the error code so the
  // failure stays visible until they confirm.
  private async fail(
    cp: Checkpoint,
    errorCode: string,
    now: Date,
  ): Promise<void> {
    this.logger.error(
      `Checkpoint ${cp.epoch} gave up after ${cp.submitAttempts} attempts (${errorCode}); its events go back in the queue`,
    );
    await this.dataSource.transaction(async (tx) => {
      await tx.update(
        Checkpoint,
        { id: cp.id },
        { status: ChainStatus.FAILED, errorCode, lastAttemptAt: now },
      );
      await this.releaseEvents(tx, cp.id, errorCode);
    });
  }

  private releaseEvents(
    tx: EntityManager,
    checkpointId: string,
    errorCode: string,
  ): Promise<unknown> {
    return tx.update(
      ChainTransaction,
      { checkpointId },
      {
        status: ChainStatus.NOT_SUBMITTED,
        checkpointId: null,
        txHash: null,
        submittedAt: null,
        errorCode,
      },
    );
  }
}
