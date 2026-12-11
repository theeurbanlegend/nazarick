// The checkpoint header datum (cardano/spec/ledger-checkpoints.md §3.2) and
// its hash. The validator checks `prev_header_hash` against
// blake2b_256(serialise_data(previous datum)), so the encoding here must be
// byte-identical to Plutus's own: a Constr 0 with an indefinite-length field
// list, minimal integers and definite byte strings.
import blake from "blakejs";
import { EMPTY_ROOT } from "./ledger-trees.js";

export interface CheckpointHeader {
  epoch: number;
  /** blake2b_256 of the previous header's datum CBOR (hex). */
  prevHeaderHash: string;
  stateRoot: string;
  eventsRoot: string;
  /** Reserved for v2 merchant attestations; EMPTY_ROOT until then. */
  attestationsRoot: string;
  /** POSIX milliseconds; must fall inside the transaction's validity range. */
  postedAt: number;
}

/** The header the init transaction locks (epoch 0, every root empty). */
export function genesisHeader(postedAt: number): CheckpointHeader {
  return {
    epoch: 0,
    prevHeaderHash: EMPTY_ROOT,
    stateRoot: EMPTY_ROOT,
    eventsRoot: EMPTY_ROOT,
    attestationsRoot: EMPTY_ROOT,
    postedAt,
  };
}

function head(major: number, n: bigint): Buffer {
  const m = major << 5;
  if (n < 24n) return Buffer.from([m | Number(n)]);
  if (n < 0x100n) return Buffer.from([m | 24, Number(n)]);
  if (n < 0x10000n) {
    const b = Buffer.alloc(3);
    b[0] = m | 25;
    b.writeUInt16BE(Number(n), 1);
    return b;
  }
  if (n < 0x100000000n) {
    const b = Buffer.alloc(5);
    b[0] = m | 26;
    b.writeUInt32BE(Number(n), 1);
    return b;
  }
  const b = Buffer.alloc(9);
  b[0] = m | 27;
  b.writeBigUInt64BE(n, 1);
  return b;
}

function natural(name: string, v: number): Buffer {
  if (!Number.isSafeInteger(v) || v < 0) {
    throw new RangeError(`${name} must be a non-negative integer, got ${v}`);
  }
  return head(0, BigInt(v));
}

function hash32(name: string, hex: string): Buffer {
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new RangeError(`${name} must be 32 bytes of lowercase hex`);
  return Buffer.concat([head(2, 32n), Buffer.from(hex, "hex")]);
}

/** The inline datum CBOR of a header, as the validator serialises it. */
export function encodeHeaderDatum(h: CheckpointHeader): Buffer {
  return Buffer.concat([
    Buffer.from("d8799f", "hex"),
    natural("epoch", h.epoch),
    hash32("prevHeaderHash", h.prevHeaderHash),
    hash32("stateRoot", h.stateRoot),
    hash32("eventsRoot", h.eventsRoot),
    hash32("attestationsRoot", h.attestationsRoot),
    natural("postedAt", h.postedAt),
    Buffer.from("ff", "hex"),
  ]);
}

/** The value the next checkpoint must carry as `prevHeaderHash`. */
export function headerHash(h: CheckpointHeader): string {
  return Buffer.from(blake.blake2b(encodeHeaderDatum(h), undefined, 32)).toString("hex");
}

function readUint(buf: Buffer, at: number): { value: number; next: number } | null {
  const first = buf[at];
  if (first === undefined || first >> 5 !== 0) return null;
  const info = first & 0x1f;
  if (info < 24) return { value: info, next: at + 1 };
  if (info > 27) return null;
  const width = 1 << (info - 24);
  if (at + 1 + width > buf.length) return null;
  const value = Number(BigInt(`0x${buf.subarray(at + 1, at + 1 + width).toString("hex")}`));
  return Number.isSafeInteger(value) ? { value, next: at + 1 + width } : null;
}

/** Reads a header back from datum CBOR; null when the bytes are not a header in this exact encoding. */
export function decodeHeaderDatum(cborHex: string): CheckpointHeader | null {
  const buf = Buffer.from(cborHex, "hex");
  if (buf.length < 4 || buf.subarray(0, 3).toString("hex") !== "d8799f") return null;
  let at = 3;
  const epoch = readUint(buf, at);
  if (!epoch) return null;
  at = epoch.next;
  const hashes: string[] = [];
  for (let i = 0; i < 4; i++) {
    if (buf[at] !== 0x58 || buf[at + 1] !== 32 || at + 34 > buf.length) return null;
    hashes.push(buf.subarray(at + 2, at + 34).toString("hex"));
    at += 34;
  }
  const postedAt = readUint(buf, at);
  if (!postedAt || postedAt.next !== buf.length - 1 || buf[buf.length - 1] !== 0xff) return null;
  const [prevHeaderHash, stateRoot, eventsRoot, attestationsRoot] = hashes;
  return { epoch: epoch.value, prevHeaderHash, stateRoot, eventsRoot, attestationsRoot, postedAt: postedAt.value };
}
