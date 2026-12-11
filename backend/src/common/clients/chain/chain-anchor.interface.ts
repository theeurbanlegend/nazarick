import type { CheckpointHeader } from 'nazarick-off-chain/ledger';

export type { CheckpointHeader };

/** The header in the live state UTxO, and the transaction that put it there. */
export interface ChainHead {
  header: CheckpointHeader;
  txHash: string;
}

export interface BuiltTx {
  txCbor: string;
  txHash: string;
}

/** Builds and signs the transactions that checkpoint the ledger on-chain. */
export interface ChainAnchor {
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
