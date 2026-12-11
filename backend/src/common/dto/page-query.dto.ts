import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateBy,
  ValidationOptions,
} from 'class-validator';
import { PAGINATION } from '../constants';
import { decodeCursor } from '../util/cursor';

export const IsPageCursor = (options?: ValidationOptions) =>
  ValidateBy(
    {
      name: 'isPageCursor',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' &&
          !(decodeCursor(value) && 'invalid' in decodeCursor(value)!),
        defaultMessage: () => 'cursor is not a valid page cursor',
      },
    },
    options,
  );

export class PageQueryDto {
  @IsOptional()
  @IsString()
  @IsPageCursor()
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit must be a whole number' })
  @Min(1, { message: `limit must be between 1 and ${PAGINATION.MAX_LIMIT}` })
  @Max(PAGINATION.MAX_LIMIT, {
    message: `limit must be between 1 and ${PAGINATION.MAX_LIMIT}`,
  })
  limit: number = PAGINATION.DEFAULT_LIMIT;
}
