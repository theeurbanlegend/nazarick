import { Global, Module } from '@nestjs/common';
import { CHAIN_MODELS } from '../../common/constants';
import { AppConfig } from '../../config/app-config.service';
import { BatchAnchoringService } from './batch-anchoring.service';
import { ChainAnchoringService } from './chain-anchoring.service';
import { ChainConfirmationJob } from './chain-confirmation.job';
import { CheckpointProofService } from './checkpoint-proof.service';
import { LedgerAnchoring } from './ledger-anchoring';
import { PositionKeys } from './position-keys';

@Global()
@Module({
  providers: [
    ChainAnchoringService,
    BatchAnchoringService,
    {
      provide: LedgerAnchoring,
      inject: [AppConfig, BatchAnchoringService, ChainAnchoringService],
      useFactory: (
        config: AppConfig,
        batches: BatchAnchoringService,
        checkpoints: ChainAnchoringService,
      ): LedgerAnchoring =>
        config.get('CHAIN_MODEL') === CHAIN_MODELS.CHECKPOINTS
          ? checkpoints
          : batches,
    },
    PositionKeys,
    ChainConfirmationJob,
    CheckpointProofService,
  ],
  exports: [
    LedgerAnchoring,
    ChainAnchoringService,
    BatchAnchoringService,
    PositionKeys,
    ChainConfirmationJob,
    CheckpointProofService,
  ],
})
export class ChainModule {}
