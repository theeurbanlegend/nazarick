import { ERROR_CODES } from '../constants';
import { AppException } from '../errors/app.exception';
import { ContactType } from '../types/enums';
import { normalizeContact } from './contact';

const KE = '254';

describe('normalizeContact', () => {
  it.each([
    ['0712 345 678', '+254712345678'],
    ['712345678', '+254712345678'],
    ['254712345678', '+254712345678'],
    ['+254 712-345-678', '+254712345678'],
    ['00254712345678', '+254712345678'],
    ['+256 772 123456', '+256772123456'],
  ])('phone %s → %s', (input, expected) => {
    expect(normalizeContact(ContactType.PHONE, input, KE)).toBe(expected);
  });

  it('lower-cases emails', () => {
    expect(
      normalizeContact(ContactType.EMAIL, ' Amina@Mail.Example ', KE),
    ).toBe('amina@mail.example');
  });

  it.each([
    [ContactType.PHONE, '12'],
    [ContactType.PHONE, 'not a number'],
    [ContactType.EMAIL, 'amina@'],
  ])('rejects %s %s', (type, value) => {
    expect(() => normalizeContact(type, value, KE)).toThrow(AppException);
    try {
      normalizeContact(type, value, KE);
    } catch (error) {
      expect((error as AppException).code).toBe(ERROR_CODES.VALIDATION_FAILED);
      expect((error as AppException).details).toEqual({
        field: 'contact.value',
      });
    }
  });
});
