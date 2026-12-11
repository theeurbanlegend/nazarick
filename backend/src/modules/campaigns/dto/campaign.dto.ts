import { Transform, Type } from 'class-transformer';
import {
  IsDefined,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { LIMITS } from '../../../common/constants';
import { CampaignStatus, EarningRuleType } from '../../../common/types/enums';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class EarningRuleDto {
  @IsEnum(EarningRuleType)
  type!: EarningRuleType;

  @IsInt()
  @Min(1)
  value!: number;
}

export class CampaignInputDto {
  @Transform(trim)
  @IsString()
  @Length(LIMITS.NAME_MIN, LIMITS.NAME_MAX)
  name!: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => EarningRuleDto)
  earningRule!: EarningRuleDto;

  @IsInt({ message: 'rewardThreshold must be a positive integer' })
  @Min(1, { message: 'rewardThreshold must be a positive integer' })
  rewardThreshold!: number;

  @Transform(trim)
  @IsString()
  @MaxLength(LIMITS.REWARD_DESCRIPTION_MAX)
  rewardDescription!: string;

  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.TERMS_MAX)
  terms?: string | null;

  @IsOptional()
  @IsIn([CampaignStatus.DRAFT, CampaignStatus.ACTIVE])
  status?: CampaignStatus.DRAFT | CampaignStatus.ACTIVE;
}

export class CampaignPatchDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(LIMITS.NAME_MIN, LIMITS.NAME_MAX)
  name?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => EarningRuleDto)
  earningRule?: EarningRuleDto;

  @IsOptional()
  @IsInt({ message: 'rewardThreshold must be a positive integer' })
  @Min(1, { message: 'rewardThreshold must be a positive integer' })
  rewardThreshold?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(LIMITS.REWARD_DESCRIPTION_MAX)
  rewardDescription?: string;

  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.TERMS_MAX)
  terms?: string | null;

  @IsOptional()
  @IsEnum(CampaignStatus)
  status?: CampaignStatus;
}

export class ListCampaignsQueryDto {
  @IsOptional()
  @IsEnum(CampaignStatus, {
    message: `status must be one of ${Object.values(CampaignStatus).join(', ')}`,
  })
  status?: CampaignStatus;
}
