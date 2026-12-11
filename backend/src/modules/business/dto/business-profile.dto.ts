import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { LIMITS, PHONE_E164_PATTERN } from '../../../common/constants';
import { BusinessCategory } from '../../../common/types/enums';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const stripSpaces = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.replace(/[\s-]/g, '') : value;

export class BusinessProfileDto {
  @Transform(trim)
  @IsString()
  @Length(LIMITS.NAME_MIN, LIMITS.NAME_MAX)
  name!: string;

  @IsEnum(BusinessCategory)
  category!: BusinessCategory;

  @Transform(trim)
  @IsString()
  @MaxLength(LIMITS.LOCATION_MAX)
  location!: string;

  @IsOptional()
  @IsUrl({ require_protocol: true })
  logoUrl?: string | null;

  @IsOptional()
  @Transform(stripSpaces)
  @Matches(PHONE_E164_PATTERN, {
    message: 'contactPhone must be in international format, e.g. +254712345678',
  })
  contactPhone?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsEmail()
  contactEmail?: string | null;
}
