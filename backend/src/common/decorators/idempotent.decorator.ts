import { applyDecorators, SetMetadata, UseInterceptors } from '@nestjs/common';
import { IDEMPOTENT_OPERATION_KEY } from '../constants';
import { IdempotencyInterceptor } from '../interceptors/idempotency.interceptor';

export const Idempotent = (operation: string) =>
  applyDecorators(
    SetMetadata(IDEMPOTENT_OPERATION_KEY, operation),
    UseInterceptors(IdempotencyInterceptor),
  );
