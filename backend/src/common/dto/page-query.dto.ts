import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString } from 'class-validator';
import { PAGINATION } from '../constants';

// List operations document no 400 response, so paging input is clamped, not rejected.
const clampLimit = ({ value }: { value: unknown }): number => {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) return PAGINATION.DEFAULT_LIMIT;
  return Math.min(Math.max(parsed, 1), PAGINATION.MAX_LIMIT);
};

export class PageQueryDto {
  @IsOptional()
  @IsString()
  cursor?: string;

  @IsOptional()
  @Transform(clampLimit)
  @IsInt()
  limit: number = PAGINATION.DEFAULT_LIMIT;
}
