import { Global, Module } from '@nestjs/common';
import {
  BLOCKCHAIN_PROVIDER,
  BLOCKCHAIN_PROVIDER_ADAPTERS,
  CHAIN_ANCHOR,
  CHAIN_ANCHOR_ADAPTERS,
  FAKE_CHAIN,
} from '../../constants';
import { AppConfig } from '../../../config/app-config.service';
import { BlockchainProvider } from './blockchain-provider.interface';
import { ChainAnchor } from './chain-anchor.interface';
import { FakeBlockchainProvider } from './fake-blockchain.provider';
import { FakeChainAnchor } from './fake-chain.anchor';

function createChainAnchor(config: AppConfig): ChainAnchor {
  switch (config.get('CHAIN_ANCHOR')) {
    case CHAIN_ANCHOR_ADAPTERS.FAKE:
      return new FakeChainAnchor();
    default:
      throw new Error(
        `CHAIN_ANCHOR=${config.get('CHAIN_ANCHOR')} is not available in this build`,
      );
  }
}

function createBlockchainProvider(config: AppConfig): BlockchainProvider {
  switch (config.get('BLOCKCHAIN_PROVIDER')) {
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
