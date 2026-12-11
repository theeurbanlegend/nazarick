import { EventType } from '../../types/enums';
import { TxRejectedError } from './blockchain-provider.interface';
import { FakeBlockchainProvider } from './fake-blockchain.provider';
import { FakeChainAnchor } from './fake-chain.anchor';
import { FakeChainState } from './fake-chain.state';

const payload = {
  eventId: 'e1',
  type: EventType.EARN,
  pointsDelta: 1,
  campaignRef: 'c1',
  holderRef: 'h1',
};

describe('fake chain adapters', () => {
  it('submits the built tx and finds it after the configured delay', async () => {
    let now = 1_000;
    const provider = new FakeBlockchainProvider({
      failRate: 0,
      foundAfterMs: 10_000,
      now: () => now,
    });
    const built = await new FakeChainAnchor().buildAnchorTx([payload]);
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

  it('rejects submissions at the configured failure rate', async () => {
    const provider = new FakeBlockchainProvider({
      failRate: 0.5,
      foundAfterMs: 0,
      random: () => 0.1,
    });
    const built = await new FakeChainAnchor().buildAnchorTx([payload]);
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
    const built = await new FakeChainAnchor(state).buildAnchorTx([payload]);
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
