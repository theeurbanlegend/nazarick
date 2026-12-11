import { Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { Public } from '../../common/decorators/auth.decorators';
import { notFound } from '../../common/errors/app.exception';
import { AppConfig } from '../../config/app-config.service';
import { DevService, SeedResult } from './dev.service';

@Public()
@Controller('dev')
export class DevController {
  constructor(
    private readonly dev: DevService,
    private readonly config: AppConfig,
  ) {}

  @Post('seed')
  @HttpCode(HttpStatus.OK)
  seedDemoData(): Promise<SeedResult> {
    if (this.config.isProduction) throw notFound();
    return this.dev.seed();
  }
}
