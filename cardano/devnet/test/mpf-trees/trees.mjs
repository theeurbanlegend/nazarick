// Round 3 phase A1: off-chain MPF trees for the ledger-checkpoints design (spec §4).
// Two-level state tree: shop subtree (blake2b_256(membershipId) -> CBOR int balance),
// top tree (blake2b_256(businessId) -> shop subtree root). Events tree per §4.2 proposal.
import { Trie, Proof } from '@aiken-lang/merkle-patricia-forestry';
import blake from 'blakejs';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const OUT = new URL('./trees-results.json', import.meta.url);
const h = (s) => Buffer.from(blake.blake2b(Buffer.from(s, 'utf8'), undefined, 32));

// Minimal canonical CBOR: ints, bytes, arrays.
function cborHead(major, n) {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  if (n < 0x100) return Buffer.from([(major << 5) | 24, n]);
  if (n < 0x10000) { const b = Buffer.alloc(3); b[0] = (major << 5) | 25; b.writeUInt16BE(n, 1); return b; }
  if (n < 0x100000000) { const b = Buffer.alloc(5); b[0] = (major << 5) | 26; b.writeUInt32BE(n, 1); return b; }
  const b = Buffer.alloc(9); b[0] = (major << 5) | 27; b.writeBigUInt64BE(BigInt(n), 1); return b;
}
export const cborInt = (v) => (v >= 0 ? cborHead(0, v) : cborHead(1, -1 - v));
const cborBytes = (buf) => Buffer.concat([cborHead(2, buf.length), buf]);
const cborArr = (items) => Buffer.concat([cborHead(4, items.length), ...items]);

function shuffle(a, seed = 1) {
  const r = a.slice(); let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

function dataset(nMemberships, nShops) {
  const shops = Array.from({ length: nShops }, () => randomUUID());
  const memberships = Array.from({ length: nMemberships }, (_, i) => ({
    id: randomUUID(), shop: shops[i % nShops], balance: 1 + ((i * 7919) % 50000),
  }));
  return { shops, memberships };
}

async function buildState({ shops, memberships }, order = (x) => x) {
  const byShop = new Map(shops.map((s) => [s, []]));
  for (const m of order(memberships)) byShop.get(m.shop).push(m);
  const subtrees = new Map();
  for (const s of order(shops)) {
    const t = new Trie();
    for (const m of byShop.get(s)) await t.insert(h(m.id), cborInt(m.balance));
    subtrees.set(s, t);
  }
  const top = new Trie();
  for (const s of order(shops)) await top.insert(h(s), subtrees.get(s).hash);
  return { top, subtrees };
}

async function buildEvents(memberships, order = (x) => x) {
  const t = new Trie();
  for (const m of order(memberships)) {
    const ev = cborArr([cborInt(0), cborBytes(h(m.id)), cborInt(m.balance)]); // [type=earn, h(membershipId), delta]
    await t.insert(h('evt-' + m.id), ev);
  }
  return t;
}

async function membershipProof(state, m) {
  const sub = state.subtrees.get(m.shop);
  const p1 = await sub.prove(h(m.id));
  const p2 = await state.top.prove(h(m.shop));
  return { p1, p2, bytes: p1.toCBOR().length + p2.toCBOR().length };
}

// Verify a two-level proof against a state root using only the proof objects (no trie access).
// Input: what a backend serves (keys, balance, JSON steps of both levels). The shop root is not
// trusted from the server: it is recomputed from the shop-level proof and fed as the top-level value.
export function verifyTwoLevel({ membershipKey, balance, shopKey, proofShop, proofTop }, stateRoot) {
  const subRoot = Proof.fromJSON(Buffer.from(membershipKey, 'hex'), cborInt(balance), proofShop).verify(true);
  const top = Proof.fromJSON(Buffer.from(shopKey, 'hex'), subRoot, proofTop).verify(true);
  return top.equals(Buffer.from(stateRoot, 'hex'));
}

const results = { lib: '@aiken-lang/merkle-patricia-forestry@1.3.1', emptyRoot: null, main: {}, sized: {} };
results.emptyRoot = { jsTrieHash: String(new Trie().hash), isEmpty: new Trie().isEmpty() };

// --- main: 10,000 memberships across 100 shops ---
{
  const ds = dataset(10_000, 100);
  let t0 = performance.now();
  const s1 = await buildState(ds);
  const buildMs = performance.now() - t0;
  const s2 = await buildState(ds, (x) => shuffle(x, 42));
  const s3 = await buildState(ds, (x) => shuffle(x, 7));
  t0 = performance.now();
  const ev = await buildEvents(ds.memberships);
  const evMs = performance.now() - t0;
  const ev2 = await buildEvents(ds.memberships, (x) => shuffle(x, 99));
  const sizes = [];
  let allVerified = true;
  for (const m of shuffle(ds.memberships, 3).slice(0, 200)) {
    const { p1, p2, bytes } = await membershipProof(s1, m);
    sizes.push(bytes);
    const served = JSON.parse(JSON.stringify({ membershipKey: h(m.id).toString('hex'), balance: m.balance,
      shopKey: h(m.shop).toString('hex'), proofShop: p1.toJSON(), proofTop: p2.toJSON() }));
    if (!verifyTwoLevel(served, s1.top.hash.toString('hex'))) allVerified = false;
  }
  // negative: wrong balance must not verify
  const m0 = ds.memberships[0];
  const { p1: b1, p2: b2 } = await membershipProof(s1, m0);
  const good0 = { membershipKey: h(m0.id).toString('hex'), balance: m0.balance, shopKey: h(m0.shop).toString('hex'),
    proofShop: b1.toJSON(), proofTop: b2.toJSON() };
  sizes.sort((a, b) => a - b);
  results.main = {
    memberships: 10_000, shops: 100,
    stateBuildMs: Math.round(buildMs), eventsBuildMs: Math.round(evMs),
    stateRoot: s1.top.hash.toString('hex'), eventsRoot: ev.hash.toString('hex'),
    shuffledSameRoot: s1.top.hash.equals(s2.top.hash) && s1.top.hash.equals(s3.top.hash),
    eventsShuffledSameRoot: ev.hash.equals(ev2.hash),
    proofBytesCbor: { samples: sizes.length, min: sizes[0], median: sizes[sizes.length >> 1], max: sizes[sizes.length - 1] },
    sampleProofBreakdown: { shopLevel: b1.toCBOR().length, topLevel: b2.toCBOR().length },
    proofsVerified: allVerified,
    wrongBalanceRejected: !verifyTwoLevel({ ...good0, balance: m0.balance + 1 }, s1.top.hash.toString('hex')),
  };
  // keep one sample for the on-chain read-back check (§8.3)
  results.main.sample = JSON.parse(JSON.stringify(good0));
  console.log('main', JSON.stringify({ ...results.main, sample: undefined }));
}

// --- sized trees for phase B roots: 10 / 1,000 / 100,000 leaves ---
for (const n of [10, 1_000, 100_000]) {
  const ds = dataset(n, Math.max(1, Math.round(n / 100)));
  const t0 = performance.now();
  const s = await buildState(ds);
  const buildMs = performance.now() - t0;
  const ev = await buildEvents(ds.memberships);
  const m = ds.memberships[n >> 1];
  const { bytes } = await membershipProof(s, m);
  results.sized[n] = { shops: ds.shops.length, stateBuildMs: Math.round(buildMs), stateRoot: s.top.hash.toString('hex'),
    eventsRoot: ev.hash.toString('hex'), sampleProofBytes: bytes };
  console.log('sized', n, JSON.stringify(results.sized[n]));
}

writeFileSync(OUT, JSON.stringify(results, null, 2));
console.log('wrote', OUT.pathname);
