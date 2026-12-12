import { randomBytes } from 'node:crypto';
import { encodeHeaderDatum, genesisHeader } from 'nazarick-off-chain/ledger';
import { keyOf, planBatch } from 'nazarick-off-chain/points';
import { FAKE_CHAIN } from '../../constants';
import {
  BatchAction,
  BuiltBatch,
  BuiltTx,
  ChainAnchor,
  ChainHead,
  CheckpointHeader,
  PositionHolding,
} from './chain-anchor.interface';
import { FakeChainState, sharedFakeChainState } from './fake-chain.state';

/**
 * Stands in for a transaction: a random hash, the checkpoint's header datum,
 * and the positions a batch leaves behind.
 */
export interface FakeTx {
  txHash: string;
  datums: string[];
  positions?: { key: string; points: string }[];
}

export class FakeChainAnchor implements ChainAnchor {
  constructor(private readonly state: FakeChainState = sharedFakeChainState) {}

  pointsPolicyId(): Promise<string> {
    return Promise.resolve(FAKE_CHAIN.POLICY_ID);
  }

  // The same planning rules as the real builder, against the fake positions.
  buildBatchTx(
    actions: BatchAction[],
    maxActions: number,
  ): Promise<BuiltBatch> {
    const holdings = actions.flatMap((a) => {
      const held = this.state.positions.get(keyOf(a));
      return held ? [{ ...a, points: held.points }] : [];
    });
    const plan = planBatch(actions, holdings, maxActions);
    if (plan.joins.length + plan.changes.length === 0) {
      return Promise.resolve({ tx: null, plan });
    }
    const built = this.build({
      datums: [],
      positions: [
        ...plan.joins.map((j) => ({ key: keyOf(j), points: `${j.points}` })),
        ...plan.changes.map((c) => ({
          key: keyOf(c),
          points: `${this.state.positions.get(keyOf(c))!.points + c.delta}`,
        })),
      ],
    });
    return Promise.resolve({
      tx: { ...built, expiresAt: Date.now() + FAKE_CHAIN.BATCH_TTL_MS },
      plan,
    });
  }

  readHolding(
    owner: string,
    campaignTag: string,
  ): Promise<PositionHolding | null> {
    const held = this.state.positions.get(keyOf({ owner, campaignTag }));
    return Promise.resolve(
      held
        ? { ...held, address: `${FAKE_CHAIN.ADDRESS_PREFIX}${owner}` }
        : null,
    );
  }

  genesisHeader(): Promise<CheckpointHeader> {
    return Promise.resolve(genesisHeader(0));
  }

  chainHead(): Promise<ChainHead | null> {
    return Promise.resolve(this.state.head);
  }

  buildCheckpointTx(header: CheckpointHeader): Promise<BuiltTx> {
    return Promise.resolve(
      this.build({ datums: [encodeHeaderDatum(header).toString('hex')] }),
    );
  }

  private build(content: Omit<FakeTx, 'txHash'>): BuiltTx {
    const tx: FakeTx = {
      txHash: randomBytes(FAKE_CHAIN.TX_HASH_BYTES).toString('hex'),
      ...content,
    };
    this.state.built.add(tx.txHash);
    return {
      txCbor: Buffer.from(JSON.stringify(tx)).toString('hex'),
      txHash: tx.txHash,
    };
  }
}
