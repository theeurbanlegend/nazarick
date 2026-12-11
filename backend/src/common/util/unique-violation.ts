import { QueryFailedError } from 'typeorm';

const PG_UNIQUE_VIOLATION = '23505';

export function isUniqueViolation(
  error: unknown,
  constraintColumn?: string,
): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driverError = error.driverError as { code?: string; detail?: string };
  if (driverError.code !== PG_UNIQUE_VIOLATION) return false;
  return (
    !constraintColumn ||
    (driverError.detail ?? '').includes(`(${constraintColumn})`)
  );
}
