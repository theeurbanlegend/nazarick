import { Body, Controller, Get, Put } from '@nestjs/common';
import {
  CurrentMerchant,
  RequireActiveMerchant,
} from '../../common/decorators/auth.decorators';
import { Business } from '../../common/presenters/api-types';
import { BusinessScopedPrincipal } from '../../common/types/auth';
import { BusinessService } from './business.service';
import { BusinessProfileDto } from './dto/business-profile.dto';

@Controller('business')
export class BusinessController {
  constructor(private readonly business: BusinessService) {}

  @Get('profile')
  getBusinessProfile(
    @CurrentMerchant() merchant: BusinessScopedPrincipal,
  ): Promise<Business> {
    return this.business.getProfile(merchant.businessId);
  }

  @Put('profile')
  @RequireActiveMerchant()
  updateBusinessProfile(
    @CurrentMerchant() merchant: BusinessScopedPrincipal,
    @Body() dto: BusinessProfileDto,
  ): Promise<Business> {
    return this.business.updateProfile(merchant.businessId, dto);
  }
}
