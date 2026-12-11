export class FakeChainState {
  readonly built = new Set<string>();
  readonly submittedAt = new Map<string, number>();
  readonly datums = new Map<string, string[]>();
}

export const sharedFakeChainState = new FakeChainState();
