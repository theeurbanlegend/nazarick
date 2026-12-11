import { Controller, Get, Inject } from '@nestjs/common';
import { APP_VERSION, BLOCKCHAIN_PROVIDER } from '../../common/constants';
import { Public } from '../../common/decorators/auth.decorators';
import { BlockchainProvider } from '../../common/clients/chain/blockchain-provider.interface';
import { Health } from '../../common/presenters/api-types';
import { AppConfig } from '../../config/app-config.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly config: AppConfig,
    @Inject(BLOCKCHAIN_PROVIDER) private readonly chain: BlockchainProvider,
  ) {}

  @Public()
  @Get()
  async getHealth(): Promise<Health> {
    const up = await this.chain.isAvailable().catch(() => false);
    return {
      status: 'ok',
      network: this.config.get('CARDANO_NETWORK'),
      chainProvider: up ? 'UP' : 'DOWN',
      version: APP_VERSION,
    };
  }
}
