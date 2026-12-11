import { randomBytes } from 'node:crypto';
import { encodeHeaderDatum, genesisHeader } from 'nazarick-off-chain/ledger';
import { FAKE_CHAIN } from '../../constants';
import {
  BuiltTx,
  ChainAnchor,
  ChainHead,
  CheckpointHeader,
} from './chain-anchor.interface';
import { FakeChainState, sharedFakeChainState } from './fake-chain.state';

/** Stands in for the checkpoint transaction: a random hash and the real header datum. */
export interface FakeTx {
  txHash: string;
  datums: string[];
}

export class FakeChainAnchor implements ChainAnchor {
  constructor(private readonly state: FakeChainState = sharedFakeChainState) {}

  genesisHeader(): Promise<CheckpointHeader> {
    return Promise.resolve(genesisHeader(0));
  }

  chainHead(): Promise<ChainHead | null> {
    return Promise.resolve(this.state.head);
  }

  buildCheckpointTx(header: CheckpointHeader): Promise<BuiltTx> {
    const tx: FakeTx = {
      txHash: randomBytes(FAKE_CHAIN.TX_HASH_BYTES).toString('hex'),
      datums: [encodeHeaderDatum(header).toString('hex')],
    };
    this.state.built.add(tx.txHash);
    return Promise.resolve({
      txCbor: Buffer.from(JSON.stringify(tx)).toString('hex'),
      txHash: tx.txHash,
    });
  }
}
