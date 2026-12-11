import { Transform, Type } from 'class-transformer';
import {
  Equals,
  IsDefined,
  IsEnum,
  IsString,
  Length,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { LIMITS } from '../../../common/constants';
import { ContactType } from '../../../common/types/enums';

export class ContactInputDto {
  @IsEnum(ContactType)
  type!: ContactType;

  @IsString()
  @MinLength(1)
  @MaxLength(254)
  value!: string;
}

export class JoinRequestDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, LIMITS.DISPLAY_NAME_MAX)
  displayName!: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => ContactInputDto)
  contact!: ContactInputDto;

  @Equals(true, { message: 'consent must be accepted to join' })
  consent!: true;
}
