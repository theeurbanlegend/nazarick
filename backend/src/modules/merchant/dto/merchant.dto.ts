import { IsOptional, IsString } from 'class-validator';
import { PageQueryDto } from '../../../common/dto/page-query.dto';

export class OverviewQueryDto {
  @IsOptional()
  @IsString()
  campaignId?: string;
}

export class MemberListQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  campaignId?: string;
}
