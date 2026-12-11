// Standalone two-level membership proof verifier (spec §4.1), used by the devnet read-back check.
import { Proof } from '@aiken-lang/merkle-patricia-forestry';

function cborHead(major, n) {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  if (n < 0x100) return Buffer.from([(major << 5) | 24, n]);
  if (n < 0x10000) { const b = Buffer.alloc(3); b[0] = (major << 5) | 25; b.writeUInt16BE(n, 1); return b; }
  if (n < 0x100000000) { const b = Buffer.alloc(5); b[0] = (major << 5) | 26; b.writeUInt32BE(n, 1); return b; }
  const b = Buffer.alloc(9); b[0] = (major << 5) | 27; b.writeBigUInt64BE(BigInt(n), 1); return b;
}
export const cborInt = (v) => (v >= 0 ? cborHead(0, v) : cborHead(1, -1 - v));

/** served = { membershipKey, balance, shopKey, proofShop, proofTop } (hex keys, JSON proof steps). */
export function verifyTwoLevel({ membershipKey, balance, shopKey, proofShop, proofTop }, stateRootHex) {
  const subRoot = Proof.fromJSON(Buffer.from(membershipKey, 'hex'), cborInt(balance), proofShop).verify(true);
  const top = Proof.fromJSON(Buffer.from(shopKey, 'hex'), subRoot, proofTop).verify(true);
  return top.equals(Buffer.from(stateRootHex, 'hex'));
}
