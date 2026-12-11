import { blake2b } from '@noble/hashes/blake2b';

const CREDENTIAL_BYTES = 28;

// Keyless placeholder owner: blake2b_224(PLATFORM_OWNER_SALT ‖ customerId). Nobody holds a
// key for it, and without the salt the credential can't be linked back to a customer.
export function holderRef(salt: string, customerId: string): string {
  const digest = blake2b(Buffer.from(`${salt}${customerId}`, 'utf8'), {
    dkLen: CREDENTIAL_BYTES,
  });
  return Buffer.from(digest).toString('hex');
}
