import { IsOptional, IsString, Matches } from 'class-validator';
import { UUID_PATTERN } from '../../../common/constants';
import { PageQueryDto } from '../../../common/dto/page-query.dto';

export class OverviewQueryDto {
  @IsOptional()
  @IsString()
  campaignId?: string;
}

export class MemberListQueryDto extends PageQueryDto {
  @IsOptional()
  @Matches(UUID_PATTERN, { message: 'campaignId must be a campaign id' })
  campaignId?: string;
}
