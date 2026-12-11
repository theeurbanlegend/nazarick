import { stableHash } from './stable-hash';

describe('stableHash', () => {
  it('ignores key order', () => {
    expect(stableHash({ a: 1, b: { c: 2, d: 3 } })).toBe(
      stableHash({ b: { d: 3, c: 2 }, a: 1 }),
    );
  });

  it('distinguishes different values', () => {
    expect(stableHash({ membershipId: 'a' })).not.toBe(
      stableHash({ membershipId: 'b' }),
    );
  });

  it('hashes an absent body', () => {
    expect(stableHash(undefined)).toMatch(/^[0-9a-f]{64}$/);
  });
});
