/** A position on the fake chain, keyed by owner and campaign tag. */
export interface FakePosition {
  points: bigint;
  txHash: string;
  outputIndex: number;
}

export class FakeChainState {
  readonly built = new Set<string>();
  readonly submittedAt = new Map<string, number>();
  readonly positions = new Map<string, FakePosition>();
}

export const sharedFakeChainState = new FakeChainState();
