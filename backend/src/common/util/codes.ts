import { randomInt } from 'node:crypto';
import { CODE_ALPHABET, CUSTOMER_CODE, JOIN_CODE } from '../constants';

export function randomCode(length: number): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

export function generateCustomerCode(): string {
  return `${CUSTOMER_CODE.PREFIX}${randomCode(CUSTOMER_CODE.RANDOM_LENGTH)}`;
}

export function joinCodeSlug(businessName: string): string {
  const firstWord = businessName
    .normalize('NFKD')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .trim()
    .split(/\s+/)[0];
  return (firstWord || JOIN_CODE.FALLBACK_SLUG).slice(
    0,
    JOIN_CODE.SLUG_MAX_LENGTH,
  );
}

export function generateJoinCode(businessName: string): string {
  return `${joinCodeSlug(businessName)}-${randomCode(JOIN_CODE.RANDOM_LENGTH)}`;
}

export function normalizeCustomerCode(input: string): string {
  return input.trim().toUpperCase();
}
