import {
  ArgumentsHost,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ERROR_CODES } from '../constants';
import { AppException } from '../errors/app.exception';
import { AllExceptionsFilter } from './all-exceptions.filter';

function run(exception: unknown) {
  const json = jest.fn();
  const status = jest.fn(() => ({ json }));
  const host = {
    switchToHttp: () => ({ getResponse: () => ({ status }) }),
  } as unknown as ArgumentsHost;
  new AllExceptionsFilter().catch(exception, host);
  return {
    status: (status.mock.calls[0] as unknown[])[0],
    body: json.mock.calls[0][0],
  };
}

describe('AllExceptionsFilter', () => {
  beforeAll(() => jest.spyOn(Logger.prototype, 'error').mockImplementation());

  it('renders app exceptions with their code and details', () => {
    const result = run(
      new AppException(ERROR_CODES.INSUFFICIENT_POINTS, 'Not enough', {
        spendable: 7,
        required: 10,
      }),
    );
    expect(result.status).toBe(HttpStatus.CONFLICT);
    expect(result.body).toEqual({
      error: {
        code: ERROR_CODES.INSUFFICIENT_POINTS,
        message: 'Not enough',
        details: { spendable: 7, required: 10 },
      },
    });
  });

  it('maps framework HTTP errors to contract codes', () => {
    const result = run(new NotFoundException('Cannot GET /nope'));
    expect(result.status).toBe(HttpStatus.NOT_FOUND);
    expect(result.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    expect(result.body.error.message).not.toContain('/nope');
  });

  it('hides unexpected errors behind INTERNAL', () => {
    const result = run(new Error('connection refused at 10.0.0.5'));
    expect(result.status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(result.body.error.code).toBe(ERROR_CODES.INTERNAL);
    expect(result.body.error.message).not.toContain('10.0.0.5');
  });
});
