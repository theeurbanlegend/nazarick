import { UUID_PATTERN } from '../constants';
import { validationFailed } from '../errors/app.exception';

export function encodeCursor(id: string): string {
  return Buffer.from(id, 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string | undefined): string | undefined {
  if (cursor === undefined || cursor === '') return undefined;
  const id = Buffer.from(cursor, 'base64url').toString('utf8');
  if (!UUID_PATTERN.test(id))
    throw validationFailed('cursor', 'cursor is not valid');
  return id;
}
