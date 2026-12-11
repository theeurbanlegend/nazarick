import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CHAIN, NODE_ENV_TEST } from '../../common/constants';
import { AppConfig } from '../../config/app-config.service';
import { ChainAnchoringService } from './chain-anchoring.service';

@Injectable()
export class ChainConfirmationJob
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(ChainConfirmationJob.name);
  private running = false;

  constructor(
    private readonly anchoring: ChainAnchoringService,
    private readonly scheduler: SchedulerRegistry,
    private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV') === NODE_ENV_TEST) return;
    const handle = setInterval(
      () => void this.runOnce(),
      CHAIN.JOB_INTERVAL_MS,
    );
    this.scheduler.addInterval(CHAIN.JOB_NAME, handle);
  }

  onApplicationShutdown(): void {
    if (this.scheduler.doesExist('interval', CHAIN.JOB_NAME)) {
      this.scheduler.deleteInterval(CHAIN.JOB_NAME);
    }
  }

  async runOnce(now = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.anchoring.retryUnsubmitted(now);
      await this.anchoring.checkPending(now);
    } catch (error) {
      this.logger.error(`Chain job failed: ${String(error)}`);
    } finally {
      this.running = false;
    }
  }
}
