import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { AdminOnly } from '../../common/decorators/auth.decorators';
import { PageQueryDto } from '../../common/dto/page-query.dto';
import {
  AdminMerchant,
  LoyaltyEvent,
  Page,
} from '../../common/presenters/api-types';
import { AdminService } from './admin.service';
import { MerchantStatusDto } from './dto/admin.dto';

@AdminOnly()
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('merchants')
  listMerchants(@Query() query: PageQueryDto): Promise<Page<AdminMerchant>> {
    return this.admin.listMerchants(query.limit, query.cursor);
  }

  @Patch('merchants/:merchantId')
  updateMerchantStatus(
    @Param('merchantId') merchantId: string,
    @Body() dto: MerchantStatusDto,
  ): Promise<AdminMerchant> {
    return this.admin.updateMerchantStatus(merchantId, dto.status);
  }

  @Get('chain-failures')
  listChainFailures(@Query() query: PageQueryDto): Promise<Page<LoyaltyEvent>> {
    return this.admin.listChainFailures(query.limit, query.cursor);
  }
}
