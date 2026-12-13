import type { ChainHead } from './chain-anchor.interface';

/** A position on the fake chain, keyed by owner and campaign tag. */
export interface FakePosition {
  points: bigint;
  txHash: string;
  outputIndex: number;
}

export class FakeChainState {
  /**
   * Null: no chain to compare with, so the database is taken as it stands.
   * Tests set it to stand for a chain; submissions then move it on.
   */
  head: ChainHead | null = null;
  readonly built = new Set<string>();
  readonly submittedAt = new Map<string, number>();
  readonly datums = new Map<string, string[]>();
  readonly positions = new Map<string, FakePosition>();
}

export const sharedFakeChainState = new FakeChainState();
