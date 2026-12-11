import { randomBytes } from 'node:crypto';
import { FAKE_CHAIN } from '../../constants';
import {
  AnchorPayload,
  BuiltAnchorTx,
  ChainAnchor,
} from './chain-anchor.interface';

export class FakeChainAnchor implements ChainAnchor {
  buildAnchorTx(events: AnchorPayload[]): Promise<BuiltAnchorTx> {
    const txHash = randomBytes(FAKE_CHAIN.TX_HASH_BYTES).toString('hex');
    const txCbor = Buffer.from(JSON.stringify({ txHash, events })).toString(
      'hex',
    );
    return Promise.resolve({ txCbor, txHash });
  }
}
