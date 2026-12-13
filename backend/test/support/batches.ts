import { INestApplication } from '@nestjs/common';
import { ChainConfirmationJob } from '../../src/modules/chain/chain-confirmation.job';
import { LedgerAnchoring } from '../../src/modules/chain/ledger-anchoring';

/** Sends what is waiting as one batch, then sees it confirmed. */
export async function batchAndConfirm(app: INestApplication): Promise<void> {
  await app.get(LedgerAnchoring).commitNow();
  await app.get(ChainConfirmationJob).runOnce();
}
