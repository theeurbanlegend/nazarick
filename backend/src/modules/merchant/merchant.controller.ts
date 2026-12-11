import { Controller, Get, Query } from '@nestjs/common';
import { CurrentMerchant } from '../../common/decorators/auth.decorators';
import {
  MemberListItem,
  MerchantOverview,
  Page,
} from '../../common/presenters/api-types';
import { BusinessScopedPrincipal } from '../../common/types/auth';
import { MemberListQueryDto, OverviewQueryDto } from './dto/merchant.dto';
import { MerchantService } from './merchant.service';

@Controller('merchant')
export class MerchantController {
  constructor(private readonly merchant: MerchantService) {}

  @Get('overview')
  getMerchantOverview(
    @CurrentMerchant() merchant: BusinessScopedPrincipal,
    @Query() query: OverviewQueryDto,
  ): Promise<MerchantOverview> {
    return this.merchant.overview(merchant.businessId, query.campaignId);
  }

  @Get('customers')
  listMerchantCustomers(
    @CurrentMerchant() merchant: BusinessScopedPrincipal,
    @Query() query: MemberListQueryDto,
  ): Promise<Page<MemberListItem>> {
    return this.merchant.customers(
      merchant.businessId,
      query.limit,
      query.campaignId,
      query.cursor,
    );
  }
}
