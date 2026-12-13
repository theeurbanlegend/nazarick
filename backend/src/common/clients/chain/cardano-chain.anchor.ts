import type { PointsSigner } from 'nazarick-off-chain/node' with {
  'resolution-mode': 'import',
};
import {
  BatchAction,
  BuiltBatch,
  ChainAnchor,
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
 * Signs with the issuer key against the points token deployed on a public
 * network (recorded in the off-chain package).
 * Submission stays with the BlockchainProvider.
 */
export class CardanoChainAnchor implements ChainAnchor {
  private points?: Promise<PointsSigner>;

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

  private loadPoints(): Promise<PointsSigner> {
    this.points ??= this.load((offChain) =>
      offChain.createPointsSigner(this.signerConfig()),
    ).catch((error: unknown) => {
      this.points = undefined;
      throw error;
    });
    return this.points;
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
