import type { ChainHead } from './chain-anchor.interface';

export class FakeChainState {
  /**
   * Null: no chain to compare with, so the database is taken as it stands.
   * Tests set it to stand for a chain; submissions then move it on.
   */
  head: ChainHead | null = null;
  readonly built = new Set<string>();
  readonly submittedAt = new Map<string, number>();
  readonly datums = new Map<string, string[]>();
}

export const sharedFakeChainState = new FakeChainState();
