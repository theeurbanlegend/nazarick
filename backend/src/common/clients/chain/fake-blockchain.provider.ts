import {
  BlockchainProvider,
  TxRejectedError,
  TxStatus,
} from './blockchain-provider.interface';

export interface FakeBlockchainOptions {
  failRate: number;
  foundAfterMs: number;
  random?: () => number;
  now?: () => number;
}

export class FakeBlockchainProvider implements BlockchainProvider {
  private readonly submittedAt = new Map<string, number>();
  private readonly random: () => number;
  private readonly now: () => number;

  constructor(private readonly options: FakeBlockchainOptions) {
    this.random = options.random ?? Math.random;
    this.now = options.now ?? Date.now;
  }

  submitTx(txCbor: string): Promise<{ txHash: string }> {
    if (this.random() < this.options.failRate) {
      return Promise.reject(new TxRejectedError('Simulated chain rejection'));
    }
    const { txHash } = JSON.parse(
      Buffer.from(txCbor, 'hex').toString('utf8'),
    ) as { txHash: string };
    this.submittedAt.set(txHash, this.now());
    return Promise.resolve({ txHash });
  }

  // A hash this instance never saw (e.g. after a restart) is treated as long confirmed.
  getTxStatus(txHash: string): Promise<TxStatus> {
    const submittedAt = this.submittedAt.get(txHash);
    if (submittedAt === undefined) {
      return Promise.resolve({
        found: true,
        confirmations: Number.MAX_SAFE_INTEGER,
      });
    }
    const elapsed = this.now() - submittedAt;
    if (elapsed < this.options.foundAfterMs) {
      return Promise.resolve({ found: false, confirmations: 0 });
    }
    const step = Math.max(this.options.foundAfterMs, 1);
    return Promise.resolve({
      found: true,
      confirmations:
        1 + Math.floor((elapsed - this.options.foundAfterMs) / step),
    });
  }

  isAvailable(): Promise<boolean> {
    return Promise.resolve(true);
  }
}
