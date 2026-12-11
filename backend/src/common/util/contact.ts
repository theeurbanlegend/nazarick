import { isEmail } from 'class-validator';
import { PHONE_E164_PATTERN } from '../constants';
import { validationFailed } from '../errors/app.exception';
import { ContactType } from '../types/enums';

export function normalizeEmail(value: string): string {
  const email = value.trim().toLowerCase();
  if (!isEmail(email)) {
    throw validationFailed('contact.value', 'Enter a valid email address');
  }
  return email;
}

// Local numbers ("0712 345 678") are read as belonging to the default country.
export function normalizePhone(
  value: string,
  defaultCountryCode: string,
): string {
  let digits = value.trim().replace(/[\s\-().]/g, '');
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  if (!digits.startsWith('+')) {
    digits = digits.startsWith(defaultCountryCode)
      ? `+${digits}`
      : `+${defaultCountryCode}${digits.replace(/^0+/, '')}`;
  }
  if (!PHONE_E164_PATTERN.test(digits)) {
    throw validationFailed(
      'contact.value',
      'Enter a valid phone number, e.g. 0712 345 678 or +254712345678',
    );
  }
  return digits;
}

export function normalizeContact(
  type: ContactType,
  value: string,
  defaultCountryCode: string,
): string {
  return type === ContactType.EMAIL
    ? normalizeEmail(value)
    : normalizePhone(value, defaultCountryCode);
}
