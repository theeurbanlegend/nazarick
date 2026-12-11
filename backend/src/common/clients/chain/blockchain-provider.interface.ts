export interface TxStatus {
  found: boolean;
  confirmations: number;
}

/** Thrown when the chain refuses a transaction, as opposed to being unreachable. */
export class TxRejectedError extends Error {}

/** Submits transactions to, and reads their status from, a blockchain. */
export interface BlockchainProvider {
  submitTx(txCbor: string): Promise<{ txHash: string }>;
  getTxStatus(txHash: string): Promise<TxStatus>;
  /** The inline datums (CBOR hex) on a transaction's outputs; null when the transaction isn't found. */
  getInlineDatums(txHash: string): Promise<string[] | null>;
  isAvailable(): Promise<boolean>;
}
