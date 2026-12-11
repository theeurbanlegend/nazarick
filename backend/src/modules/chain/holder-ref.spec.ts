import { holderRef } from './holder-ref';

describe('holderRef', () => {
  it('is a 28-byte credential hash', () => {
    expect(holderRef('salt', 'customer-1')).toMatch(/^[0-9a-f]{56}$/);
  });

  it('is deterministic and depends on both salt and customer', () => {
    expect(holderRef('salt', 'customer-1')).toBe(
      holderRef('salt', 'customer-1'),
    );
    expect(holderRef('salt', 'customer-1')).not.toBe(
      holderRef('salt', 'customer-2'),
    );
    expect(holderRef('salt', 'customer-1')).not.toBe(
      holderRef('other', 'customer-1'),
    );
  });
});
