import {
  BlockchainProvider,
  TxRejectedError,
  TxStatus,
} from './blockchain-provider.interface';
import { FakeChainState, sharedFakeChainState } from './fake-chain.state';

export interface FakeBlockchainOptions {
  failRate: number;
  foundAfterMs: number;
  random?: () => number;
  now?: () => number;
  state?: FakeChainState;
}

export class FakeBlockchainProvider implements BlockchainProvider {
  private readonly state: FakeChainState;
  private readonly random: () => number;
  private readonly now: () => number;

  constructor(private readonly options: FakeBlockchainOptions) {
    this.random = options.random ?? Math.random;
    this.now = options.now ?? Date.now;
    this.state = options.state ?? sharedFakeChainState;
  }

  submitTx(txCbor: string): Promise<{ txHash: string }> {
    if (this.random() < this.options.failRate) {
      return Promise.reject(new TxRejectedError('Simulated chain rejection'));
    }
    const { txHash } = JSON.parse(
      Buffer.from(txCbor, 'hex').toString('utf8'),
    ) as { txHash: string };
    this.state.submittedAt.set(txHash, this.now());
    return Promise.resolve({ txHash });
  }

  // A hash built in this process but never submitted is not on chain. One this process
  // never built (it predates a restart) is assumed to have landed long ago.
  getTxStatus(txHash: string): Promise<TxStatus> {
    const submittedAt = this.state.submittedAt.get(txHash);
    if (submittedAt === undefined && this.state.built.has(txHash)) {
      return Promise.resolve({ found: false, confirmations: 0 });
    }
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
