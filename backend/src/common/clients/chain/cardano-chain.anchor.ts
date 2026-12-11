import type { LedgerSigner } from 'nazarick-off-chain/node' with {
  'resolution-mode': 'import',
};
import {
  BuiltTx,
  ChainAnchor,
  ChainHead,
  CheckpointHeader,
} from './chain-anchor.interface';

export interface CardanoChainAnchorSettings {
  network: 'preview' | 'preprod' | 'mainnet';
  demeterApiKey: string;
  issuerMnemonic: string;
}

/**
 * Signs checkpoints with the issuer key against the ledger deployed on a public
 * network (recorded in the off-chain package). Submission stays with the
 * BlockchainProvider.
 */
export class CardanoChainAnchor implements ChainAnchor {
  private signer?: Promise<LedgerSigner>;

  constructor(private readonly settings: CardanoChainAnchorSettings) {}

  async genesisHeader(): Promise<CheckpointHeader> {
    return (await this.load()).genesisHeader();
  }

  async chainHead(): Promise<ChainHead> {
    return (await this.load()).chainHead();
  }

  async buildCheckpointTx(header: CheckpointHeader): Promise<BuiltTx> {
    return (await this.load()).buildCheckpointTx(header);
  }

  // The off-chain package is ESM only; a dynamic import loads it from this
  // CommonJS build, once, on first use.
  private load(): Promise<LedgerSigner> {
    this.signer ??= import('nazarick-off-chain/node')
      .then(({ createLedgerSigner }) =>
        createLedgerSigner({
          network: this.settings.network,
          demeterApiKey: this.settings.demeterApiKey,
          mnemonic: this.settings.issuerMnemonic.trim().split(/\s+/),
        }),
      )
      .catch((error: unknown) => {
        this.signer = undefined;
        throw error;
      });
    return this.signer;
  }
}
