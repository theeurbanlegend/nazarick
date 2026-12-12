// The points token's off-chain rules that need no chain connection: asset
// names, and how a queue of actions becomes one batch
// (cardano/spec/loyalty-points.md §4.1).

import blake from "blakejs";

export const TAG_BYTES = 28;
const MEMBERSHIP_SUFFIX = "6d";

/** ADA held by every position. Covers the minimum for any points quantity. */
export const POSITION_LOVELACE = 1_500_000n;

const HEX = /^[0-9a-f]*$/;

function assertHash(value: string, what: string): void {
  if (value.length !== TAG_BYTES * 2 || !HEX.test(value)) {
    throw new Error(`${what} must be ${TAG_BYTES} bytes of lowercase hex`);
  }
}

const hash224 = (text: string) => Buffer.from(blake.blake2b(Buffer.from(text, "utf8"), undefined, TAG_BYTES)).toString("hex");

/**
 * A customer's owner credential: blake2b_224(salt ‖ customerId). Nobody holds
 * a key for it, and without the salt it cannot be linked back to the customer.
 */
export function ownerCredential(salt: string, customerId: string): string {
  return hash224(`${salt}${customerId}`);
}

/** A campaign's tag: blake2b_224(campaignId). */
export function campaignTag(campaignId: string): string {
  return hash224(campaignId);
}

/** Asset name of a campaign's points: its tag. */
export function pointsName(campaignTag: string): string {
  assertHash(campaignTag, "A campaign tag");
  return campaignTag;
}

/** Asset name of a campaign's membership unit: its tag followed by "m". */
export function membershipName(campaignTag: string): string {
  return pointsName(campaignTag) + MEMBERSHIP_SUFFIX;
}

/** One queued change to one customer's position in one campaign. */
export type BatchAction = {
  /** The customer's owner credential: 28 bytes of hex. */
  owner: string;
  campaignTag: string;
  /** Points to add (earn), remove (redemption) or 0 (a join with no points). */
  delta: bigint;
  /** The ledger events this action stands for. */
  eventIds: string[];
};

export type PositionKey = { owner: string; campaignTag: string };

export const keyOf = (k: PositionKey) => `${k.owner}:${k.campaignTag}`;

/** One position's net change in a batch. */
export type NetAction = PositionKey & { delta: bigint; eventIds: string[] };

/** A position as the chain holds it now. */
export type Holding = PositionKey & { points: bigint };

export type BatchPlan = {
  /** Positions to create, each with its membership unit. */
  joins: (NetAction & { points: bigint })[];
  /** Existing positions whose balance changes. */
  changes: NetAction[];
  /** Events whose position ends the batch unchanged: nothing to send. */
  unchanged: string[];
  /** Events left for the next batch. */
  deferred: string[];
  /** Events the chain can never accept as queued. */
  rejected: { eventIds: string[]; reason: "INSUFFICIENT_POINTS" }[];
};

/** One net action per position, in the order positions first appear. */
export function netActions(actions: BatchAction[]): NetAction[] {
  const byKey = new Map<string, NetAction>();
  for (const a of actions) {
    assertHash(a.owner, "An owner credential");
    pointsName(a.campaignTag);
    const net = byKey.get(keyOf(a));
    if (net) {
      net.delta += a.delta;
      net.eventIds.push(...a.eventIds);
    } else {
      byKey.set(keyOf(a), { ...a, eventIds: [...a.eventIds] });
    }
  }
  return [...byKey.values()];
}

/** Net mint of a plan per asset name, zero entries left out. */
export function mintOf(plan: Pick<BatchPlan, "joins" | "changes">): Record<string, bigint> {
  const minted: Record<string, bigint> = {};
  const add = (name: string, quantity: bigint) => {
    const total = (minted[name] ?? 0n) + quantity;
    if (total === 0n) delete minted[name];
    else minted[name] = total;
  };
  for (const j of plan.joins) {
    add(membershipName(j.campaignTag), 1n);
    add(pointsName(j.campaignTag), j.points);
  }
  for (const c of plan.changes) add(pointsName(c.campaignTag), c.delta);
  return minted;
}

/**
 * Turns queued actions into at most `maxActions` on-chain actions.
 * `holdings` are the current positions of the keys the actions name.
 */
export function planBatch(actions: BatchAction[], holdings: Holding[], maxActions: number): BatchPlan {
  const held = new Map(holdings.map((h) => [keyOf(h), h]));
  const plan: BatchPlan = { joins: [], changes: [], unchanged: [], deferred: [], rejected: [] };
  for (const net of netActions(actions)) {
    const holding = held.get(keyOf(net));
    if ((holding?.points ?? 0n) + net.delta < 0n) {
      plan.rejected.push({ eventIds: net.eventIds, reason: "INSUFFICIENT_POINTS" });
    } else if (holding && net.delta === 0n) {
      plan.unchanged.push(...net.eventIds);
    } else if (plan.joins.length + plan.changes.length >= maxActions) {
      plan.deferred.push(...net.eventIds);
    } else if (holding) {
      plan.changes.push(net);
    } else {
      plan.joins.push({ ...net, points: net.delta });
    }
  }
  // The token's third-party logic refuses a transaction that mints nothing, so
  // changes that cancel out exactly cannot all go together: one waits.
  if (plan.changes.length > 0 && Object.keys(mintOf(plan)).length === 0) {
    plan.deferred.push(...plan.changes.pop()!.eventIds);
  }
  return plan;
}
