import type { LedgerSigner, PointsSigner } from 'nazarick-off-chain/node' with {
  'resolution-mode': 'import',
};
import {
  BatchAction,
  BuiltBatch,
  BuiltTx,
  ChainAnchor,
  ChainHead,
  CheckpointHeader,
  PositionHolding,
} from './chain-anchor.interface';

export interface CardanoChainAnchorSettings {
  network: 'preview' | 'preprod' | 'mainnet';
  demeterApiKey: string;
  issuerMnemonic: string;
}

type OffChain = typeof import('nazarick-off-chain/node', {
  with: { 'resolution-mode': 'import' },
});

/**
 * Signs with the issuer key against the points token and the checkpoint ledger
 * deployed on a public network (both recorded in the off-chain package).
 * Submission stays with the BlockchainProvider.
 */
export class CardanoChainAnchor implements ChainAnchor {
  private points?: Promise<PointsSigner>;
  private ledger?: Promise<LedgerSigner>;

  constructor(private readonly settings: CardanoChainAnchorSettings) {}

  async pointsPolicyId(): Promise<string> {
    return (await this.loadPoints()).policyId;
  }

  async buildBatchTx(
    actions: BatchAction[],
    maxActions: number,
  ): Promise<BuiltBatch> {
    return (await this.loadPoints()).buildBatchTx(actions, { maxActions });
  }

  async readHolding(
    owner: string,
    campaignTag: string,
  ): Promise<PositionHolding | null> {
    return (await this.loadPoints()).readHolding(owner, campaignTag);
  }

  async genesisHeader(): Promise<CheckpointHeader> {
    return (await this.loadLedger()).genesisHeader();
  }

  async chainHead(): Promise<ChainHead> {
    return (await this.loadLedger()).chainHead();
  }

  async buildCheckpointTx(header: CheckpointHeader): Promise<BuiltTx> {
    return (await this.loadLedger()).buildCheckpointTx(header);
  }

  private loadPoints(): Promise<PointsSigner> {
    this.points ??= this.load((offChain) =>
      offChain.createPointsSigner(this.signerConfig()),
    ).catch((error: unknown) => {
      this.points = undefined;
      throw error;
    });
    return this.points;
  }

  private loadLedger(): Promise<LedgerSigner> {
    this.ledger ??= this.load((offChain) =>
      offChain.createLedgerSigner(this.signerConfig()),
    ).catch((error: unknown) => {
      this.ledger = undefined;
      throw error;
    });
    return this.ledger;
  }

  private signerConfig() {
    return {
      network: this.settings.network,
      demeterApiKey: this.settings.demeterApiKey,
      mnemonic: this.settings.issuerMnemonic.trim().split(/\s+/),
    };
  }

  // The off-chain package is ESM only; a dynamic import loads it from this
  // CommonJS build on first use.
  private async load<T>(
    create: (offChain: OffChain) => Promise<T>,
  ): Promise<T> {
    return create(await import('nazarick-off-chain/node'));
  }
}
