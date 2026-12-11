import { Transform, Type } from 'class-transformer';
import {
  IsDefined,
  IsEmail,
  IsString,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PASSWORD_MIN_LENGTH } from '../../../common/constants';
import { BusinessProfileDto } from '../../business/dto/business-profile.dto';

const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class RegisterDto {
  @Transform(normalizeEmail)
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH)
  password!: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => BusinessProfileDto)
  business!: BusinessProfileDto;
}

export class LoginDto {
  @Transform(normalizeEmail)
  @IsEmail()
  email!: string;

  @IsString()
  password!: string;
}
