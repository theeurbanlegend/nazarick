import { Injectable } from '@nestjs/common';
import {
  CODE_GENERATION_MAX_ATTEMPTS,
  ERROR_CODES,
  UUID_PATTERN,
} from '../../common/constants';
import {
  AppException,
  notFound,
  validationFailed,
} from '../../common/errors/app.exception';
import { Campaign as CampaignView } from '../../common/presenters/api-types';
import { presentCampaign } from '../../common/presenters/presenters';
import { CampaignStatus } from '../../common/types/enums';
import { generateJoinCode } from '../../common/util/codes';
import { isUniqueViolation } from '../../common/util/unique-violation';
import { Campaign } from '../../database/entities';
import {
  BusinessRepository,
  CampaignRepository,
  MembershipRepository,
} from '../../database/repositories';
import { AppConfig } from '../../config/app-config.service';
import { CampaignInputDto, CampaignPatchDto } from './dto/campaign.dto';

@Injectable()
export class CampaignsService {
  constructor(
    private readonly campaigns: CampaignRepository,
    private readonly memberships: MembershipRepository,
    private readonly businesses: BusinessRepository,
    private readonly config: AppConfig,
  ) {}

  async list(businessId: string, status?: string): Promise<CampaignView[]> {
    if (status !== undefined && !this.isStatus(status)) return [];
    const campaigns = await this.campaigns.find({
      where: { businessId, ...(status ? { status } : {}) },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    const counts = await this.memberCounts(campaigns.map((c) => c.id));
    return campaigns.map((c) => this.present(c, counts.get(c.id) ?? 0));
  }

  async create(
    businessId: string,
    dto: CampaignInputDto,
  ): Promise<CampaignView> {
    const business = await this.businesses.findOneByOrFail({ id: businessId });
    for (let attempt = 1; ; attempt++) {
      try {
        const campaign = await this.campaigns.save(
          this.campaigns.create({
            businessId,
            name: dto.name,
            earningRuleType: dto.earningRule.type,
            earningRuleValue: dto.earningRule.value,
            rewardThreshold: dto.rewardThreshold,
            rewardDescription: dto.rewardDescription,
            terms: dto.terms ?? null,
            status: dto.status ?? CampaignStatus.ACTIVE,
            joinCode: generateJoinCode(business.name),
          }),
        );
        return this.present(campaign, 0);
      } catch (error) {
        if (!isUniqueViolation(error, 'join_code')) throw error;
        if (attempt >= CODE_GENERATION_MAX_ATTEMPTS) throw error;
      }
    }
  }

  async get(businessId: string, campaignId: string): Promise<CampaignView> {
    const campaign = await this.findOwned(businessId, campaignId);
    return this.present(campaign, await this.memberCount(campaign.id));
  }

  async update(
    businessId: string,
    campaignId: string,
    dto: CampaignPatchDto,
  ): Promise<CampaignView> {
    if (Object.values(dto).every((v) => v === undefined)) {
      throw validationFailed('body', 'Send at least one field to change');
    }
    const campaign = await this.findOwned(businessId, campaignId);
    const memberCount = await this.memberCount(campaign.id);

    const rulesChange =
      (dto.earningRule !== undefined &&
        (dto.earningRule.type !== campaign.earningRuleType ||
          dto.earningRule.value !== campaign.earningRuleValue)) ||
      (dto.rewardThreshold !== undefined &&
        dto.rewardThreshold !== campaign.rewardThreshold);
    if (rulesChange && memberCount > 0) {
      throw new AppException(
        ERROR_CODES.CAMPAIGN_LOCKED,
        'The earning rule and reward threshold can’t change once customers have joined',
      );
    }

    if (dto.name !== undefined) campaign.name = dto.name;
    if (dto.earningRule !== undefined) {
      campaign.earningRuleType = dto.earningRule.type;
      campaign.earningRuleValue = dto.earningRule.value;
    }
    if (dto.rewardThreshold !== undefined) {
      campaign.rewardThreshold = dto.rewardThreshold;
    }
    if (dto.rewardDescription !== undefined) {
      campaign.rewardDescription = dto.rewardDescription;
    }
    if (dto.terms !== undefined) campaign.terms = dto.terms;
    if (dto.status !== undefined) campaign.status = dto.status;

    return this.present(await this.campaigns.save(campaign), memberCount);
  }

  async findOwned(businessId: string, campaignId: string): Promise<Campaign> {
    if (!UUID_PATTERN.test(campaignId)) throw notFound('Campaign');
    const campaign = await this.campaigns.findOneBy({
      id: campaignId,
      businessId,
    });
    if (!campaign) throw notFound('Campaign');
    return campaign;
  }

  private isStatus(value: string): value is CampaignStatus {
    return (Object.values(CampaignStatus) as string[]).includes(value);
  }

  private present(campaign: Campaign, memberCount: number): CampaignView {
    return presentCampaign(
      campaign,
      memberCount,
      this.config.get('FRONTEND_BASE_URL'),
    );
  }

  private memberCount(campaignId: string): Promise<number> {
    return this.memberships.countBy({ campaignId });
  }

  private async memberCounts(
    campaignIds: string[],
  ): Promise<Map<string, number>> {
    if (campaignIds.length === 0) return new Map();
    const rows: { campaign_id: string; count: string }[] =
      await this.memberships.query(
        `SELECT campaign_id, COUNT(*) AS count FROM memberships
         WHERE campaign_id = ANY($1::uuid[]) GROUP BY campaign_id`,
        [campaignIds],
      );
    return new Map(rows.map((r) => [r.campaign_id, Number(r.count)]));
  }
}
