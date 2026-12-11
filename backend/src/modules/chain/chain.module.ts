import { Global, Module } from '@nestjs/common';
import { ChainAnchoringService } from './chain-anchoring.service';
import { ChainConfirmationJob } from './chain-confirmation.job';
import { CheckpointProofService } from './checkpoint-proof.service';

@Global()
@Module({
  providers: [
    ChainAnchoringService,
    ChainConfirmationJob,
    CheckpointProofService,
  ],
  exports: [
    ChainAnchoringService,
    ChainConfirmationJob,
    CheckpointProofService,
  ],
})
export class ChainModule {}
