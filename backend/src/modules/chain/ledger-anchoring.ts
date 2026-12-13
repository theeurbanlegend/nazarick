/** Records the ledger's events on the chain. One implementation per chain model. */
export abstract class LedgerAnchoring {
  /** One job tick: move what is in flight along, then send what is due. */
  abstract runOnce(now?: Date): Promise<void>;
  /** Sends whatever is waiting right away, unless something is already in flight. */
  abstract commitNow(now?: Date): Promise<void>;
  /**
   * A redemption needs this membership's pending points: how many seconds
   * until they should have confirmed.
   */
  abstract confirmingRetryAfter(
    businessId: string,
    membershipId: string,
    now?: Date,
  ): Promise<number>;
}
