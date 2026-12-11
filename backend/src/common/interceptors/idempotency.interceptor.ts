import {
  CallHandler,
  ExecutionContext,
  HttpStatus,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Response } from 'express';
import { from, Observable, of, switchMap, tap, catchError } from 'rxjs';
import {
  ERROR_CODES,
  IDEMPOTENCY_KEY_HEADER,
  IDEMPOTENCY_SCOPE_PUBLIC,
  IDEMPOTENT_OPERATION_KEY,
  TOKEN_TYPES,
  UUID_PATTERN,
} from '../constants';
import { AppException, validationFailed } from '../errors/app.exception';
import { AuthenticatedRequest } from '../types/auth';
import { stableHash } from '../util/stable-hash';
import { IdempotencyRecordRepository } from '../../database/repositories';

const KEY_FIELD = 'Idempotency-Key';

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly records: IdempotencyRecordRepository,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const operation = this.reflector.get<string>(
      IDEMPOTENT_OPERATION_KEY,
      context.getHandler(),
    );
    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest>();
    const response = http.getResponse<Response>();

    const key = this.readKey(request);
    const scope = `${operation}:${this.actorScope(request)}`;
    const requestHash = stableHash({
      params: request.params,
      body: request.body as unknown,
    });

    return from(this.claim(scope, key, requestHash)).pipe(
      switchMap((claimed) => {
        if (!claimed)
          return from(this.replay(scope, key, requestHash, response));
        return next.handle().pipe(
          switchMap((body: unknown) =>
            from(this.complete(scope, key, response.statusCode, body)).pipe(
              switchMap(() => of(body)),
            ),
          ),
          catchError((error: unknown) =>
            from(this.release(scope, key)).pipe(
              tap(() => {
                throw error;
              }),
            ),
          ),
        );
      }),
    );
  }

  private readKey(request: AuthenticatedRequest): string {
    const value = request.headers[IDEMPOTENCY_KEY_HEADER];
    if (typeof value !== 'string' || value.length === 0) {
      throw validationFailed(KEY_FIELD, `${KEY_FIELD} header is required`);
    }
    if (!UUID_PATTERN.test(value)) {
      throw validationFailed(KEY_FIELD, `${KEY_FIELD} must be a UUID`);
    }
    return value.toLowerCase();
  }

  private actorScope(request: AuthenticatedRequest): string {
    const principal = request.principal;
    if (principal?.kind === TOKEN_TYPES.MERCHANT) {
      return principal.businessId ?? principal.userId;
    }
    if (principal?.kind === TOKEN_TYPES.CUSTOMER) return principal.customerId;
    return IDEMPOTENCY_SCOPE_PUBLIC;
  }

  private async claim(
    scope: string,
    key: string,
    requestHash: string,
  ): Promise<boolean> {
    const result = await this.records
      .createQueryBuilder()
      .insert()
      .values({ scope, key, requestHash })
      .orIgnore()
      .returning('id')
      .execute();
    return result.raw.length > 0;
  }

  private async replay(
    scope: string,
    key: string,
    requestHash: string,
    response: Response,
  ): Promise<unknown> {
    const record = await this.records.findOneBy({ scope, key });
    if (!record || record.requestHash !== requestHash) {
      throw new AppException(
        ERROR_CODES.IDEMPOTENCY_CONFLICT,
        'This Idempotency-Key was already used for a different request',
      );
    }
    if (record.responseStatus === null) {
      throw new AppException(
        ERROR_CODES.IDEMPOTENCY_CONFLICT,
        'A request with this Idempotency-Key is still being processed; retry shortly',
      );
    }
    response.status(HttpStatus.OK);
    return record.responseBody;
  }

  private async complete(
    scope: string,
    key: string,
    status: number,
    body: unknown,
  ): Promise<void> {
    await this.records.update(
      { scope, key },
      { responseStatus: status, responseBody: body as object },
    );
  }

  private async release(scope: string, key: string): Promise<void> {
    await this.records.delete({ scope, key });
  }
}
