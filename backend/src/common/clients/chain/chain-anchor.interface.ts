import type { BatchAction, BatchPlan } from 'nazarick-off-chain/points';

export type { BatchAction, BatchPlan };

export interface BuiltTx {
  txCbor: string;
  txHash: string;
}

export interface BuiltBatch {
  /** Null when no queued action needs a transaction. */
  tx: (BuiltTx & { expiresAt: number }) | null;
  /** What became of every action: sent, unchanged, deferred or refused. */
  plan: BatchPlan;
}

/** A membership's position as the chain holds it. */
export interface PositionHolding {
  points: bigint;
  address: string;
  txHash: string;
  outputIndex: number;
}

/** Builds and signs the transactions that record the ledger on-chain. */
export interface ChainAnchor {
  /** Policy id of the points token. */
  pointsPolicyId(): Promise<string>;
  /**
   * One signed batch transaction for the queued actions: it creates the
   * positions that don't exist yet and mints or burns each position's net
   * change. It reads the positions from the chain, so the plan reflects what
   * the chain holds, not what the database expects.
   */
  buildBatchTx(actions: BatchAction[], maxActions: number): Promise<BuiltBatch>;
  /** One position, found by its membership unit; null when the chain has none. */
  readHolding(
    owner: string,
    campaignTag: string,
  ): Promise<PositionHolding | null>;
}
