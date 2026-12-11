import { EventType } from '../../types/enums';

/** What gets anchored for one loyalty event. Never carries personal data. */
export interface AnchorPayload {
  eventId: string;
  type: EventType;
  pointsDelta: number;
  campaignRef: string;
  holderRef: string;
}

export interface BuiltAnchorTx {
  txCbor: string;
  txHash: string;
}

/** Builds and signs the transaction that anchors loyalty events on-chain. */
export interface ChainAnchor {
  buildAnchorTx(events: AnchorPayload[]): Promise<BuiltAnchorTx>;
}
