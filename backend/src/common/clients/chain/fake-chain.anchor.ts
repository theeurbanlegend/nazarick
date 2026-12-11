import { randomBytes } from 'node:crypto';
import { FAKE_CHAIN } from '../../constants';
import {
  AnchorPayload,
  BuiltAnchorTx,
  ChainAnchor,
} from './chain-anchor.interface';
import { FakeChainState, sharedFakeChainState } from './fake-chain.state';

export class FakeChainAnchor implements ChainAnchor {
  constructor(private readonly state: FakeChainState = sharedFakeChainState) {}

  buildAnchorTx(events: AnchorPayload[]): Promise<BuiltAnchorTx> {
    const txHash = randomBytes(FAKE_CHAIN.TX_HASH_BYTES).toString('hex');
    const txCbor = Buffer.from(JSON.stringify({ txHash, events })).toString(
      'hex',
    );
    this.state.built.add(txHash);
    return Promise.resolve({ txCbor, txHash });
  }
}
