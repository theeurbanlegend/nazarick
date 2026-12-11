export class FakeChainState {
  readonly built = new Set<string>();
  readonly submittedAt = new Map<string, number>();
}

export const sharedFakeChainState = new FakeChainState();
