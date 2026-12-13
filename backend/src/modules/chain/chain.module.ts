import { Global, Module } from '@nestjs/common';
import { BatchAnchoringService } from './batch-anchoring.service';
import { ChainConfirmationJob } from './chain-confirmation.job';
import { LedgerAnchoring } from './ledger-anchoring';
import { PositionKeys } from './position-keys';

@Global()
@Module({
  providers: [
    BatchAnchoringService,
    { provide: LedgerAnchoring, useExisting: BatchAnchoringService },
    PositionKeys,
    ChainConfirmationJob,
  ],
  exports: [
    LedgerAnchoring,
    BatchAnchoringService,
    PositionKeys,
    ChainConfirmationJob,
  ],
})
export class ChainModule {}
