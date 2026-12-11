import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  CurrentMerchant,
  CurrentPrincipal,
  MerchantOrCustomerAuth,
  RequireActiveMerchant,
} from '../../common/decorators/auth.decorators';
import { Idempotent } from '../../common/decorators/idempotent.decorator';
import {
  EarnResponse,
  LookupResult,
  LoyaltyEvent,
  Page,
  RedeemResponse,
} from '../../common/presenters/api-types';
import { BusinessScopedPrincipal, Principal } from '../../common/types/auth';
import {
  EarnRequestDto,
  ListEventsQueryDto,
  LookupQueryDto,
  RedeemRequestDto,
} from './dto/loyalty.dto';
import { LoyaltyService } from './loyalty.service';

@Controller()
export class LoyaltyController {
  constructor(private readonly loyalty: LoyaltyService) {}

  @Get('customers/lookup')
  lookupCustomer(
    @CurrentMerchant() merchant: BusinessScopedPrincipal,
    @Query() query: LookupQueryDto,
  ): Promise<LookupResult> {
    return this.loyalty.lookup(merchant.businessId, query.code ?? '');
  }

  @RequireActiveMerchant()
  @Post('loyalty/earn')
  @Idempotent('earnPoints')
  earnPoints(
    @CurrentMerchant() merchant: BusinessScopedPrincipal,
    @Body() dto: EarnRequestDto,
  ): Promise<EarnResponse> {
    return this.loyalty.earn(merchant, dto);
  }

  @RequireActiveMerchant()
  @Post('loyalty/redeem')
  @Idempotent('redeemReward')
  redeemReward(
    @CurrentMerchant() merchant: BusinessScopedPrincipal,
    @Body() dto: RedeemRequestDto,
  ): Promise<RedeemResponse> {
    return this.loyalty.redeem(merchant, dto);
  }

  @Get('loyalty/events')
  listEvents(
    @CurrentMerchant() merchant: BusinessScopedPrincipal,
    @Query() query: ListEventsQueryDto,
  ): Promise<Page<LoyaltyEvent>> {
    return this.loyalty.listEvents(merchant.businessId, query);
  }

  @MerchantOrCustomerAuth()
  @Get('loyalty/events/:eventId')
  getEvent(
    @CurrentPrincipal() principal: Principal,
    @Param('eventId') eventId: string,
  ): Promise<LoyaltyEvent> {
    return this.loyalty.getEvent(principal, eventId);
  }
}
