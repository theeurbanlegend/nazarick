import { Global, Module } from '@nestjs/common';
import { ChainAnchoringService } from './chain-anchoring.service';
import { ChainConfirmationJob } from './chain-confirmation.job';

@Global()
@Module({
  providers: [ChainAnchoringService, ChainConfirmationJob],
  exports: [ChainAnchoringService, ChainConfirmationJob],
})
export class ChainModule {}
