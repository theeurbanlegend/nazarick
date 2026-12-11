import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  CurrentMerchant,
  RequireActiveMerchant,
} from '../../common/decorators/auth.decorators';
import { Campaign } from '../../common/presenters/api-types';
import { BusinessScopedPrincipal } from '../../common/types/auth';
import { CampaignsService } from './campaigns.service';
import {
  CampaignInputDto,
  CampaignPatchDto,
  ListCampaignsQueryDto,
} from './dto/campaign.dto';

@Controller('campaigns')
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get()
  async listCampaigns(
    @CurrentMerchant() merchant: BusinessScopedPrincipal,
    @Query() query: ListCampaignsQueryDto,
  ): Promise<{ items: Campaign[] }> {
    return {
      items: await this.campaigns.list(merchant.businessId, query.status),
    };
  }

  @Post()
  @RequireActiveMerchant()
  createCampaign(
    @CurrentMerchant() merchant: BusinessScopedPrincipal,
    @Body() dto: CampaignInputDto,
  ): Promise<Campaign> {
    return this.campaigns.create(merchant.businessId, dto);
  }

  @Get(':campaignId')
  getCampaign(
    @CurrentMerchant() merchant: BusinessScopedPrincipal,
    @Param('campaignId') campaignId: string,
  ): Promise<Campaign> {
    return this.campaigns.get(merchant.businessId, campaignId);
  }

  @Patch(':campaignId')
  @RequireActiveMerchant()
  updateCampaign(
    @CurrentMerchant() merchant: BusinessScopedPrincipal,
    @Param('campaignId') campaignId: string,
    @Body() dto: CampaignPatchDto,
  ): Promise<Campaign> {
    return this.campaigns.update(merchant.businessId, campaignId, dto);
  }
}
