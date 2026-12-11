import { HttpStatus } from '@nestjs/common';
import { ERROR_CODES, ErrorCode } from '../constants';

const STATUS_BY_CODE: Record<ErrorCode, HttpStatus> = {
  [ERROR_CODES.VALIDATION_FAILED]: HttpStatus.BAD_REQUEST,
  [ERROR_CODES.UNAUTHENTICATED]: HttpStatus.UNAUTHORIZED,
  [ERROR_CODES.FORBIDDEN]: HttpStatus.FORBIDDEN,
  [ERROR_CODES.MERCHANT_SUSPENDED]: HttpStatus.FORBIDDEN,
  [ERROR_CODES.NOT_FOUND]: HttpStatus.NOT_FOUND,
  [ERROR_CODES.EMAIL_TAKEN]: HttpStatus.CONFLICT,
  [ERROR_CODES.CAMPAIGN_PAUSED]: HttpStatus.CONFLICT,
  [ERROR_CODES.CAMPAIGN_LOCKED]: HttpStatus.CONFLICT,
  [ERROR_CODES.INSUFFICIENT_POINTS]: HttpStatus.CONFLICT,
  [ERROR_CODES.POINTS_CONFIRMING]: HttpStatus.CONFLICT,
  [ERROR_CODES.IDEMPOTENCY_CONFLICT]: HttpStatus.CONFLICT,
  [ERROR_CODES.RATE_LIMITED]: HttpStatus.TOO_MANY_REQUESTS,
  [ERROR_CODES.INTERNAL]: HttpStatus.INTERNAL_SERVER_ERROR,
};

export class AppException extends Error {
  readonly status: HttpStatus;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.status = STATUS_BY_CODE[code];
  }
}

export const notFound = (what = 'Resource') =>
  new AppException(ERROR_CODES.NOT_FOUND, `${what} not found`);

export const validationFailed = (field: string, message: string) =>
  new AppException(ERROR_CODES.VALIDATION_FAILED, message, { field });

export const unauthenticated = (message = 'Sign in to continue') =>
  new AppException(ERROR_CODES.UNAUTHENTICATED, message);
