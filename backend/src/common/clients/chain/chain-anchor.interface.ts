import type { CheckpointHeader } from 'nazarick-off-chain/ledger';
import type { BatchAction, BatchPlan } from 'nazarick-off-chain/points';

export type { BatchAction, BatchPlan, CheckpointHeader };

/** The header in the live state UTxO, and the transaction that put it there. */
export interface ChainHead {
  header: CheckpointHeader;
  txHash: string;
}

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

  /** The header the state UTxO was initialised with; epoch 1 links to it. */
  genesisHeader(): Promise<CheckpointHeader>;
  /**
   * The checkpoint the chain holds now. Null when there is no chain to read
   * (the fake adapter), and the database's record is taken as it stands.
   */
  chainHead(): Promise<ChainHead | null>;
  /** Spends the current state UTxO and locks `header` as the new state. Roots only. */
  buildCheckpointTx(header: CheckpointHeader): Promise<BuiltTx>;
}
