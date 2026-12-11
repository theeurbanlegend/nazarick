import { Global, Logger, Module } from '@nestjs/common';
import {
  BLOCKCHAIN_PROVIDER,
  BLOCKCHAIN_PROVIDER_ADAPTERS,
  CHAIN_ANCHOR,
  CHAIN_ANCHOR_ADAPTERS,
  FAKE_CHAIN,
} from '../../constants';
import { AppConfig } from '../../../config/app-config.service';
import { Network } from '../../types/enums';
import { BlockchainProvider } from './blockchain-provider.interface';
import { CardanoChainAnchor } from './cardano-chain.anchor';
import { ChainAnchor } from './chain-anchor.interface';
import { DemeterBlockchainProvider } from './demeter-blockchain.provider';
import { FakeBlockchainProvider } from './fake-blockchain.provider';
import { FakeChainAnchor } from './fake-chain.anchor';

type ChainConfig = Pick<AppConfig, 'get'>;

export function createChainAnchor(config: ChainConfig): ChainAnchor {
  switch (config.get('CHAIN_ANCHOR')) {
    case CHAIN_ANCHOR_ADAPTERS.FAKE:
      return new FakeChainAnchor();
    case CHAIN_ANCHOR_ADAPTERS.CARDANO: {
      const network = config.get('CARDANO_NETWORK');
      if (network === Network.DEVNET) {
        throw new Error(
          'CHAIN_ANCHOR=cardano needs a public network with a deployed ledger',
        );
      }
      return new CardanoChainAnchor({
        network,
        demeterApiKey: config.get('DEMETER_API_KEY')!,
        issuerMnemonic: config.get('ISSUER_MNEMONIC')!,
      });
    }
    default:
      throw new Error(
        `CHAIN_ANCHOR=${config.get('CHAIN_ANCHOR')} is not available in this build`,
      );
  }
}

export function createBlockchainProvider(
  config: ChainConfig,
): BlockchainProvider {
  switch (config.get('BLOCKCHAIN_PROVIDER')) {
    case BLOCKCHAIN_PROVIDER_ADAPTERS.DEMETER:
      if (config.get('CHAIN_ANCHOR') === CHAIN_ANCHOR_ADAPTERS.FAKE) {
        new Logger('ChainClients').warn(
          'CHAIN_ANCHOR=fake builds placeholder transactions that a real chain will reject',
        );
      }
      return DemeterBlockchainProvider.fromSettings({
        network: config.get('CARDANO_NETWORK'),
        apiKey: config.get('DEMETER_API_KEY'),
        apiUrl: config.get('DEMETER_API_URL'),
        submitApiUrl: config.get('DEMETER_SUBMIT_API_URL'),
        submitApiKey: config.get('DEMETER_SUBMIT_API_KEY'),
      });
    case BLOCKCHAIN_PROVIDER_ADAPTERS.FAKE:
      return new FakeBlockchainProvider({
        failRate: config.get('FAKE_CHAIN_FAIL_RATE'),
        foundAfterMs:
          config.get('FAKE_CHAIN_FOUND_AFTER_MS') ?? FAKE_CHAIN.FOUND_AFTER_MS,
      });
    default:
      throw new Error(
        `BLOCKCHAIN_PROVIDER=${config.get('BLOCKCHAIN_PROVIDER')} is not available in this build`,
      );
  }
}

@Global()
@Module({
  providers: [
    {
      provide: CHAIN_ANCHOR,
      inject: [AppConfig],
      useFactory: createChainAnchor,
    },
    {
      provide: BLOCKCHAIN_PROVIDER,
      inject: [AppConfig],
      useFactory: createBlockchainProvider,
    },
  ],
  exports: [CHAIN_ANCHOR, BLOCKCHAIN_PROVIDER],
})
export class ChainClientsModule {}
