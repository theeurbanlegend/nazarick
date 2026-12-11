import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ChainClientsModule } from './common/clients/chain/chain-clients.module';
import { NODE_ENV_TEST } from './common/constants';
import { AuthGuard } from './common/guards/auth.guard';
import { AppConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { AdminModule } from './modules/admin/admin.module';
import { AuthModule } from './modules/auth/auth.module';
import { BusinessModule } from './modules/business/business.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { ChainModule } from './modules/chain/chain.module';
import { CustomerModule } from './modules/customer/customer.module';
import { DevModule } from './modules/dev/dev.module';
import { HealthModule } from './modules/health/health.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { LoyaltyModule } from './modules/loyalty/loyalty.module';
import { MerchantModule } from './modules/merchant/merchant.module';
import { PublicModule } from './modules/public/public.module';

const isTest = process.env.NODE_ENV === NODE_ENV_TEST;

@Module({
  imports: [
    AppConfigModule,
    ScheduleModule.forRoot(),
    DatabaseModule,
    ChainClientsModule,
    LedgerModule,
    ChainModule,
    AuthModule,
    HealthModule,
    BusinessModule,
    CampaignsModule,
    PublicModule,
    CustomerModule,
    LoyaltyModule,
    MerchantModule,
    AdminModule,
    DevModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
