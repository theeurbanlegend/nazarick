import { describe, expect, it } from "vitest";
import { EMPTY_ROOT } from "./ledger-trees.js";
import {
  decodeHeaderDatum,
  encodeHeaderDatum,
  genesisHeader,
  headerHash,
  type CheckpointHeader,
} from "./ledger-header.js";

// Datums the devnet node accepted in the round-3 preflight
// (cardano/devnet/test/results/checkpoint-results.json): genesis, then epochs 1 and 2.
const GENESIS_CBOR =
  "d8799f00582000000000000000000000000000000000000000000000000000000000000000005820000000000000000000000000000000000000000000000000000000000000000058200000000000000000000000000000000000000000000000000000000000000000582000000000000000000000000000000000000000000000000000000000000000001b000001a266295ae0ff";
const EPOCH_1: CheckpointHeader = {
  epoch: 1,
  prevHeaderHash: "a8aec61a000f89874c69beba48ca1fe07e7ac706e546fa6f60f2a9643f4fad86",
  stateRoot: "a319a06877464973a0d53029739879c1e6bc8bf9911be088a7835515773bde03",
  eventsRoot: "67553faaf8fbeef8ee319cca7776d3e4c72c16ad0205fcfbbaade1cafc42f60b",
  attestationsRoot: EMPTY_ROOT,
  postedAt: 0x1a266295ec8,
};
const EPOCH_1_CBOR =
  "d8799f015820a8aec61a000f89874c69beba48ca1fe07e7ac706e546fa6f60f2a9643f4fad865820a319a06877464973a0d53029739879c1e6bc8bf9911be088a7835515773bde03582067553faaf8fbeef8ee319cca7776d3e4c72c16ad0205fcfbbaade1cafc42f60b582000000000000000000000000000000000000000000000000000000000000000001b000001a266295ec8ff";
const EPOCH_2_PREV = "1280c151d4a5a6a6155b2d7f5fa270f51f52961022fa0268a4659cc3b70ee7b7";

describe("checkpoint header", () => {
  it("encodes byte-for-byte as the datums the node accepted", () => {
    expect(encodeHeaderDatum(genesisHeader(0x1a266295ae0)).toString("hex")).toBe(GENESIS_CBOR);
    expect(encodeHeaderDatum(EPOCH_1).toString("hex")).toBe(EPOCH_1_CBOR);
  });

  it("hashes each header to the next one's prevHeaderHash", () => {
    expect(headerHash(genesisHeader(0x1a266295ae0))).toBe(EPOCH_1.prevHeaderHash);
    expect(headerHash(EPOCH_1)).toBe(EPOCH_2_PREV);
  });

  it("reads a header back from its datum, and nothing else", () => {
    expect(decodeHeaderDatum(EPOCH_1_CBOR)).toEqual(EPOCH_1);
    expect(decodeHeaderDatum(GENESIS_CBOR)).toEqual(genesisHeader(0x1a266295ae0));
    expect(decodeHeaderDatum(EPOCH_1_CBOR.slice(0, -2))).toBeNull();
    expect(decodeHeaderDatum(`${EPOCH_1_CBOR.slice(0, -2)}00ff`)).toBeNull();
    expect(decodeHeaderDatum("d87980")).toBeNull();
  });

  it("refuses values the validator could never accept", () => {
    expect(() => encodeHeaderDatum({ ...EPOCH_1, epoch: -1 })).toThrow(/epoch/);
    expect(() => encodeHeaderDatum({ ...EPOCH_1, stateRoot: "abc" })).toThrow(/stateRoot/);
    expect(() => encodeHeaderDatum({ ...EPOCH_1, postedAt: 1.5 })).toThrow(/postedAt/);
  });
});
