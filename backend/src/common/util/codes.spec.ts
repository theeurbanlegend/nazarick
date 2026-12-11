import { CODE_ALPHABET, CUSTOMER_CODE, JOIN_CODE } from '../constants';
import {
  generateCustomerCode,
  generateJoinCode,
  joinCodeSlug,
  normalizeCustomerCode,
} from './codes';

describe('codes', () => {
  it('generates customer codes from the unambiguous alphabet', () => {
    const code = generateCustomerCode();
    expect(code.startsWith(CUSTOMER_CODE.PREFIX)).toBe(true);
    const random = code.slice(CUSTOMER_CODE.PREFIX.length);
    expect(random).toHaveLength(CUSTOMER_CODE.RANDOM_LENGTH);
    expect([...random].every((ch) => CODE_ALPHABET.includes(ch))).toBe(true);
  });

  it('derives the join code slug from the business name', () => {
    expect(joinCodeSlug('Kinyozi Fresh Cuts')).toBe('KINYOZI');
    expect(joinCodeSlug("Mama Njeri's Kitchen")).toBe('MAMA');
    expect(joinCodeSlug('Café Ngong')).toBe('CAFE');
    expect(joinCodeSlug('Supercalifragilistic Salon')).toHaveLength(
      JOIN_CODE.SLUG_MAX_LENGTH,
    );
    expect(joinCodeSlug('!!!')).toBe(JOIN_CODE.FALLBACK_SLUG);
  });

  it('appends a random suffix to the join code', () => {
    expect(generateJoinCode('Kinyozi Fresh Cuts')).toMatch(
      new RegExp(`^KINYOZI-[${CODE_ALPHABET}]{${JOIN_CODE.RANDOM_LENGTH}}$`),
    );
  });

  it('normalises typed customer codes', () => {
    expect(normalizeCustomerCode(' jp-7k3q ')).toBe('JP-7K3Q');
  });
});
