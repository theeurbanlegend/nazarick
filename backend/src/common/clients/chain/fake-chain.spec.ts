import { TxRejectedError } from './blockchain-provider.interface';
import { FakeBlockchainProvider } from './fake-blockchain.provider';
import { FakeChainAnchor } from './fake-chain.anchor';
import { FakeChainState } from './fake-chain.state';

const join = {
  owner: 'ab'.repeat(28),
  campaignTag: 'cd'.repeat(28),
  delta: 5n,
  eventIds: ['e1'],
};

async function buildJoin(state?: FakeChainState) {
  const { tx } = await new FakeChainAnchor(state).buildBatchTx([join], 10);
  return tx!;
}

describe('fake chain adapters', () => {
  it('submits the built tx and finds it after the configured delay', async () => {
    let now = 1_000;
    const provider = new FakeBlockchainProvider({
      failRate: 0,
      foundAfterMs: 10_000,
      now: () => now,
    });
    const built = await buildJoin();
    expect(built.txHash).toMatch(/^[0-9a-f]{64}$/);

    await expect(provider.submitTx(built.txCbor)).resolves.toEqual({
      txHash: built.txHash,
    });
    await expect(provider.getTxStatus(built.txHash)).resolves.toEqual({
      found: false,
      confirmations: 0,
    });
    now += 10_000;
    await expect(provider.getTxStatus(built.txHash)).resolves.toEqual({
      found: true,
      confirmations: 1,
    });
  });

  it('records the positions of a submitted batch only', async () => {
    const state = new FakeChainState();
    const provider = new FakeBlockchainProvider({
      failRate: 0,
      foundAfterMs: 0,
      state,
    });
    const anchor = new FakeChainAnchor(state);
    const built = await buildJoin(state);
    await expect(
      anchor.readHolding(join.owner, join.campaignTag),
    ).resolves.toBeNull();
    await provider.submitTx(built.txCbor);
    await expect(
      anchor.readHolding(join.owner, join.campaignTag),
    ).resolves.toMatchObject({ points: 5n, txHash: built.txHash });
  });

  it('rejects submissions at the configured failure rate', async () => {
    const provider = new FakeBlockchainProvider({
      failRate: 0.5,
      foundAfterMs: 0,
      random: () => 0.1,
    });
    const built = await buildJoin();
    await expect(provider.submitTx(built.txCbor)).rejects.toBeInstanceOf(
      TxRejectedError,
    );
  });

  it('does not find a tx that was built but never submitted', async () => {
    const state = new FakeChainState();
    const provider = new FakeBlockchainProvider({
      failRate: 0,
      foundAfterMs: 0,
      state,
    });
    const built = await buildJoin(state);
    await expect(provider.getTxStatus(built.txHash)).resolves.toEqual({
      found: false,
      confirmations: 0,
    });
  });

  it('assumes a hash from before a restart has landed', async () => {
    const provider = new FakeBlockchainProvider({
      failRate: 0,
      foundAfterMs: 0,
      state: new FakeChainState(),
    });
    await expect(provider.getTxStatus('ab'.repeat(32))).resolves.toMatchObject({
      found: true,
    });
  });
});
