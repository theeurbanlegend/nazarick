import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { LIMITS, UUID_PATTERN } from '../../../common/constants';
import { PageQueryDto } from '../../../common/dto/page-query.dto';

export class EarnRequestDto {
  @IsString()
  membershipId!: string;

  @IsOptional()
  @IsInt({ message: 'purchaseAmountKes must be a whole number of shillings' })
  @Min(1, { message: 'purchaseAmountKes must be at least 1' })
  purchaseAmountKes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.PURCHASE_REFERENCE_MAX)
  purchaseReference?: string | null;
}

export class RedeemRequestDto {
  @IsString()
  membershipId!: string;
}

export class LookupQueryDto {
  @IsString({ message: 'code is required' })
  @IsNotEmpty({ message: 'code is required' })
  code!: string;
}

export class ListEventsQueryDto extends PageQueryDto {
  @IsOptional()
  @Matches(UUID_PATTERN, { message: 'campaignId must be a campaign id' })
  campaignId?: string;

  @IsOptional()
  @Matches(UUID_PATTERN, { message: 'membershipId must be a membership id' })
  membershipId?: string;
}
