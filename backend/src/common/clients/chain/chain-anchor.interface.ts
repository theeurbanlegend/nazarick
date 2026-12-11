import type { CheckpointHeader } from 'nazarick-off-chain/ledger';

export type { CheckpointHeader };

export interface BuiltTx {
  txCbor: string;
  txHash: string;
}

/** Builds and signs the transactions that checkpoint the ledger on-chain. */
export interface ChainAnchor {
  /** The header the state UTxO was initialised with; epoch 1 links to it. */
  genesisHeader(): Promise<CheckpointHeader>;
  /** Spends the current state UTxO and locks `header` as the new state. Roots only. */
  buildCheckpointTx(header: CheckpointHeader): Promise<BuiltTx>;
}
