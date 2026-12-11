import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { LIMITS } from '../../../common/constants';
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
  @IsOptional()
  @IsString()
  code?: string;
}

export class ListEventsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  campaignId?: string;

  @IsOptional()
  @IsString()
  membershipId?: string;
}
