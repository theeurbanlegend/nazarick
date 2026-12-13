import { INestApplication } from '@nestjs/common';
import { CHECKPOINT } from '../../src/common/constants';
import { AppConfig } from '../../src/config/app-config.service';
import { ChainConfirmationJob } from '../../src/modules/chain/chain-confirmation.job';
import { LedgerAnchoring } from '../../src/modules/chain/ledger-anchoring';

/** A moment `windows` checkpoint windows from now. */
export function windowsLater(app: INestApplication, windows = 1): Date {
  const minutes = app.get(AppConfig).get('CHECKPOINT_WINDOW_MINUTES');
  return new Date(Date.now() + windows * minutes * CHECKPOINT.MINUTE_MS);
}

/** Ends the current window: the first tick commits what is waiting, the second sees it confirmed. */
export async function checkpointAndConfirm(
  app: INestApplication,
): Promise<void> {
  const job = app.get(ChainConfirmationJob);
  const at = windowsLater(app);
  await job.runOnce(at);
  await job.runOnce(at);
}

/** Sends what is waiting as one batch, then sees it confirmed. */
export async function batchAndConfirm(app: INestApplication): Promise<void> {
  await app.get(LedgerAnchoring).commitNow();
  await app.get(ChainConfirmationJob).runOnce();
}
