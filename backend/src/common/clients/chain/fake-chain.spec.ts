import {
  decodeHeaderDatum,
  genesisHeader,
  headerHash,
} from 'nazarick-off-chain/ledger';
import { TxRejectedError } from './blockchain-provider.interface';
import { FakeBlockchainProvider } from './fake-blockchain.provider';
import { FakeChainAnchor } from './fake-chain.anchor';
import { FakeChainState } from './fake-chain.state';

const header = {
  ...genesisHeader(1_000),
  epoch: 1,
  prevHeaderHash: headerHash(genesisHeader(0)),
  stateRoot: 'ab'.repeat(32),
};

describe('fake chain adapters', () => {
  it('submits the built tx and finds it after the configured delay', async () => {
    let now = 1_000;
    const provider = new FakeBlockchainProvider({
      failRate: 0,
      foundAfterMs: 10_000,
      now: () => now,
    });
    const built = await new FakeChainAnchor().buildCheckpointTx(header);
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

  it('reads back the header datum of a submitted checkpoint only', async () => {
    const state = new FakeChainState();
    const provider = new FakeBlockchainProvider({
      failRate: 0,
      foundAfterMs: 0,
      state,
    });
    const built = await new FakeChainAnchor(state).buildCheckpointTx(header);
    await expect(provider.getInlineDatums(built.txHash)).resolves.toBeNull();
    await provider.submitTx(built.txCbor);
    const datums = await provider.getInlineDatums(built.txHash);
    expect(datums?.map(decodeHeaderDatum)).toEqual([header]);
  });

  it('starts from a genesis header at epoch 0', async () => {
    const genesis = await new FakeChainAnchor().genesisHeader();
    expect(genesis.epoch).toBe(0);
  });

  it('rejects submissions at the configured failure rate', async () => {
    const provider = new FakeBlockchainProvider({
      failRate: 0.5,
      foundAfterMs: 0,
      random: () => 0.1,
    });
    const built = await new FakeChainAnchor().buildCheckpointTx(header);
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
    const built = await new FakeChainAnchor(state).buildCheckpointTx(header);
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
