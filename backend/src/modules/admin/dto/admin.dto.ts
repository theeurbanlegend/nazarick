import { IsEnum } from 'class-validator';
import { MerchantStatus } from '../../../common/types/enums';

export class MerchantStatusDto {
  @IsEnum(MerchantStatus)
  status!: MerchantStatus;
}
