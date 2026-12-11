import { UUID_PATTERN } from '../constants';

export function encodeCursor(id: string): string {
  return Buffer.from(id, 'utf8').toString('base64url');
}

export type DecodedCursor = { id: string } | { invalid: true } | undefined;

export function decodeCursor(cursor: string | undefined): DecodedCursor {
  if (cursor === undefined || cursor === '') return undefined;
  const id = Buffer.from(cursor, 'base64url').toString('utf8');
  return UUID_PATTERN.test(id) ? { id } : { invalid: true };
}

export function isUuid(value: string | undefined): value is string {
  return value !== undefined && UUID_PATTERN.test(value);
}
