import { Inject, Injectable, Logger } from '@nestjs/common';
import { IsNull, LessThan, Not } from 'typeorm';
import {
  BLOCKCHAIN_PROVIDER,
  CHAIN,
  CHAIN_ANCHOR,
  CHAIN_ERROR_CODES,
} from '../../common/constants';
import {
  BlockchainProvider,
  TxRejectedError,
} from '../../common/clients/chain/blockchain-provider.interface';
import { ChainAnchor } from '../../common/clients/chain/chain-anchor.interface';
import { ChainStatus } from '../../common/types/enums';
import { ChainTransaction } from '../../database/entities';
import {
  ChainTransactionRepository,
  LoyaltyEventRepository,
} from '../../database/repositories';
import { AppConfig } from '../../config/app-config.service';
import { holderRef } from './holder-ref';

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

@Injectable()
export class ChainAnchoringService {
  private readonly logger = new Logger(ChainAnchoringService.name);

  constructor(
    @Inject(CHAIN_ANCHOR) private readonly anchor: ChainAnchor,
    @Inject(BLOCKCHAIN_PROVIDER) private readonly provider: BlockchainProvider,
    private readonly chainTxs: ChainTransactionRepository,
    private readonly events: LoyaltyEventRepository,
    private readonly config: AppConfig,
  ) {}

  async submitNow(chainTxId: string): Promise<void> {
    try {
      const claimed = await this.claimForSubmission(chainTxId, new Date());
      if (claimed) await this.submit(claimed);
    } catch (error) {
      this.logger.error(`Anchoring ${chainTxId} failed: ${String(error)}`);
    }
  }

  async retryUnsubmitted(now = new Date()): Promise<void> {
    const due = await this.chainTxs.find({
      where: [
        { status: ChainStatus.NOT_SUBMITTED, lastAttemptAt: IsNull() },
        {
          status: ChainStatus.NOT_SUBMITTED,
          lastAttemptAt: LessThan(
            new Date(now.getTime() - CHAIN.RETRY_BACKOFF_MS),
          ),
        },
      ],
      order: { createdAt: 'ASC' },
      take: CHAIN.JOB_BATCH_SIZE,
    });
    for (const tx of due) {
      const claimed = await this.claimForSubmission(tx.id, now);
      if (claimed) await this.submit(claimed);
    }
  }

  async checkPending(now = new Date()): Promise<void> {
    const pending = await this.chainTxs.find({
      where: { status: ChainStatus.PENDING, txHash: Not(IsNull()) },
      order: { submittedAt: 'ASC' },
      take: CHAIN.JOB_BATCH_SIZE,
    });
    for (const tx of pending) {
      try {
        const status = await this.provider.getTxStatus(tx.txHash!);
        if (status.found && status.confirmations >= CHAIN.CONFIRMATION_DEPTH) {
          await this.transition(tx.id, ChainStatus.PENDING, {
            status: ChainStatus.CONFIRMED,
            confirmedAt: now,
            errorCode: null,
          });
        } else if (
          tx.submittedAt &&
          now.getTime() - tx.submittedAt.getTime() > CHAIN.PENDING_TIMEOUT_MS
        ) {
          await this.transition(tx.id, ChainStatus.PENDING, {
            status: ChainStatus.FAILED,
            errorCode: CHAIN_ERROR_CODES.CONFIRMATION_TIMEOUT,
          });
        }
      } catch (error) {
        this.logger.warn(
          `Status check for ${tx.txHash} failed: ${String(error)}`,
        );
      }
    }
  }

  // An atomic claim stops the request path and the background job from both
  // submitting the same event.
  private async claimForSubmission(
    chainTxId: string,
    now: Date,
  ): Promise<ChainTransaction | null> {
    const result = await this.chainTxs
      .createQueryBuilder()
      .update()
      .set({
        lastAttemptAt: now,
        submitAttempts: () => 'submit_attempts + 1',
      })
      .where('id = :id', { id: chainTxId })
      .andWhere('status = :status', { status: ChainStatus.NOT_SUBMITTED })
      .andWhere('(last_attempt_at IS NULL OR last_attempt_at < :cutoff)', {
        cutoff: new Date(now.getTime() - CHAIN.RETRY_BACKOFF_MS),
      })
      .returning('*')
      .execute();
    if (result.affected !== 1) return null;
    return this.chainTxs.findOneBy({ id: chainTxId });
  }

  private async submit(tx: ChainTransaction): Promise<void> {
    try {
      // A previous attempt may have reached the chain even though we never saw the
      // answer; resubmitting a rebuilt tx would then anchor the event twice.
      if (tx.builtTxHash) {
        const status = await this.provider.getTxStatus(tx.builtTxHash);
        if (status.found) return this.markSubmitted(tx, tx.builtTxHash);
      }
      if (!tx.txCbor) await this.build(tx);
      const { txHash } = await withTimeout(
        this.provider.submitTx(tx.txCbor!),
        CHAIN.SUBMIT_TIMEOUT_MS,
      );
      await this.markSubmitted(tx, txHash);
    } catch (error) {
      await this.recordFailedAttempt(tx, error);
    }
  }

  private async build(tx: ChainTransaction): Promise<void> {
    const event = await this.events.findOneByOrFail({ id: tx.loyaltyEventId });
    const built = await this.anchor.buildAnchorTx([
      {
        eventId: event.id,
        type: event.type,
        pointsDelta: event.pointsDelta,
        campaignRef: event.campaignId,
        holderRef: holderRef(
          this.config.get('PLATFORM_OWNER_SALT') ?? '',
          event.customerId,
        ),
      },
    ]);
    tx.txCbor = built.txCbor;
    tx.builtTxHash = built.txHash;
    await this.chainTxs.update(
      { id: tx.id },
      { txCbor: built.txCbor, builtTxHash: built.txHash },
    );
  }

  private async markSubmitted(
    tx: ChainTransaction,
    txHash: string,
  ): Promise<void> {
    await this.transition(tx.id, ChainStatus.NOT_SUBMITTED, {
      status: ChainStatus.PENDING,
      txHash,
      submittedAt: new Date(),
      errorCode: null,
    });
  }

  private async recordFailedAttempt(
    tx: ChainTransaction,
    error: unknown,
  ): Promise<void> {
    const rejected = error instanceof TxRejectedError;
    const errorCode = rejected
      ? CHAIN_ERROR_CODES.TX_REJECTED
      : CHAIN_ERROR_CODES.PROVIDER_UNAVAILABLE;
    this.logger.warn(
      `Submission attempt ${tx.submitAttempts} for event ${tx.loyaltyEventId} failed: ${errorCode}`,
    );
    const exhausted = tx.submitAttempts >= CHAIN.MAX_SUBMIT_ATTEMPTS;
    await this.transition(tx.id, ChainStatus.NOT_SUBMITTED, {
      ...(rejected ? { txCbor: null, builtTxHash: null } : {}),
      ...(exhausted ? { status: ChainStatus.FAILED, errorCode } : {}),
    });
  }

  private async transition(
    id: string,
    from: ChainStatus,
    changes: Partial<ChainTransaction>,
  ): Promise<void> {
    if (Object.keys(changes).length === 0) return;
    await this.chainTxs.update({ id, status: from }, changes);
  }
}
