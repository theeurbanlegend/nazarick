import { describe, expect, it } from "vitest";

import {
  campaignTag,
  ownerCredential,
  type BatchAction,
  type Holding,
  membershipName,
  mintOf,
  netActions,
  planBatch,
  pointsName,
} from "./points.js";

const TAG_A = "a1".repeat(28);
const TAG_B = "b2".repeat(28);
const owner = (n: number) => n.toString(16).padStart(2, "0").repeat(28);

let seq = 0;
const action = (n: number, delta: bigint, campaignTag = TAG_A): BatchAction => ({
  owner: owner(n),
  campaignTag,
  delta,
  eventIds: [`e${++seq}`],
});
const holding = (n: number, points: bigint, campaignTag = TAG_A): Holding => ({
  owner: owner(n),
  campaignTag,
  points,
});

describe("asset names", () => {
  it("names points by the campaign tag and membership by the tag followed by m", () => {
    expect(pointsName(TAG_A)).toBe(TAG_A);
    expect(membershipName(TAG_A)).toBe(`${TAG_A}6d`);
  });

  it("refuses a tag that is not 28 bytes of hex", () => {
    expect(() => pointsName("abcd")).toThrow();
    expect(() => membershipName("Z".repeat(56))).toThrow();
  });
});

describe("credentials", () => {
  it("derives a 28-byte owner from the salt and the customer id", () => {
    const owner = ownerCredential("salt", "3f0c2a52-0000-4000-8000-000000000001");
    expect(owner).toMatch(/^[0-9a-f]{56}$/);
    expect(ownerCredential("salt", "3f0c2a52-0000-4000-8000-000000000001")).toBe(owner);
    expect(ownerCredential("other", "3f0c2a52-0000-4000-8000-000000000001")).not.toBe(owner);
  });

  it("matches blake2b-224 test vectors", () => {
    expect(campaignTag("")).toBe("836cc68931c2e4e3e838602eca1902591d216837bafddfe6f0c8cb07");
    expect(ownerCredential("ab", "c")).toBe(campaignTag("abc"));
    expect(campaignTag("abc")).toBe("9bd237b02a29e43bdd6738afa5b53ff0eee178d6210b618e4511aec8");
  });
});

describe("netActions", () => {
  it("merges a position's actions into one net change, keeping every event", () => {
    const nets = netActions([action(1, 10n), action(2, 5n), action(1, -4n), action(1, 3n, TAG_B)]);
    expect(nets.map((n) => [n.owner, n.campaignTag, n.delta])).toEqual([
      [owner(1), TAG_A, 6n],
      [owner(2), TAG_A, 5n],
      [owner(1), TAG_B, 3n],
    ]);
    expect(nets[0]!.eventIds).toHaveLength(2);
  });

  it("refuses an owner that is not a 28-byte credential", () => {
    expect(() => netActions([{ owner: "00", campaignTag: TAG_A, delta: 1n, eventIds: [] }])).toThrow();
  });
});

describe("planBatch", () => {
  it("joins customers with no position, even with no points", () => {
    const plan = planBatch([action(1, 0n), action(2, 9n)], [], 25);
    expect(plan.joins.map((j) => j.points)).toEqual([0n, 9n]);
    expect(plan.changes).toEqual([]);
    expect(mintOf(plan)).toEqual({ [membershipName(TAG_A)]: 2n, [TAG_A]: 9n });
  });

  it("nets earns against redemptions of one campaign in the mint", () => {
    const plan = planBatch([action(1, 10n), action(2, -4n)], [holding(1, 1n), holding(2, 4n)], 25);
    expect(plan.changes).toHaveLength(2);
    expect(mintOf(plan)).toEqual({ [TAG_A]: 6n });
  });

  it("keeps campaigns apart in the mint", () => {
    const plan = planBatch(
      [action(1, 10n), action(1, -10n, TAG_B)],
      [holding(1, 0n), holding(1, 10n, TAG_B)],
      25,
    );
    expect(mintOf(plan)).toEqual({ [TAG_A]: 10n, [TAG_B]: -10n });
  });

  it("sends nothing for a position whose actions cancel", () => {
    const plan = planBatch([action(1, 5n), action(1, -5n)], [holding(1, 20n)], 25);
    expect(plan.changes).toEqual([]);
    expect(plan.unchanged).toHaveLength(2);
  });

  it("holds one change back when the changes would mint nothing", () => {
    const plan = planBatch([action(1, 5n), action(2, -5n)], [holding(1, 0n), holding(2, 5n)], 25);
    expect(plan.changes).toHaveLength(1);
    expect(plan.deferred).toHaveLength(1);
    expect(mintOf(plan)).toEqual({ [TAG_A]: 5n });
  });

  it("sends changes that cancel when a join mints beside them", () => {
    const plan = planBatch(
      [action(1, 5n), action(2, -5n), action(3, 0n)],
      [holding(1, 0n), holding(2, 5n)],
      25,
    );
    expect(plan.changes).toHaveLength(2);
    expect(plan.deferred).toEqual([]);
    expect(mintOf(plan)).toEqual({ [membershipName(TAG_A)]: 1n });
  });

  it("defers what is over the limit, oldest first in", () => {
    const actions = [action(1, 1n), action(2, 1n), action(3, 1n), action(1, 1n)];
    const plan = planBatch(actions, [holding(1, 0n)], 2);
    expect(plan.changes.map((c) => c.owner)).toEqual([owner(1)]);
    expect(plan.changes[0]!.delta).toBe(2n);
    expect(plan.joins.map((j) => j.owner)).toEqual([owner(2)]);
    expect(plan.deferred).toEqual(actions[2]!.eventIds);
  });

  it("rejects a redemption the position cannot cover, without stopping the rest", () => {
    const plan = planBatch([action(1, -5n), action(2, -1n), action(3, 2n)], [holding(1, 4n)], 25);
    expect(plan.rejected.map((r) => r.reason)).toEqual(["INSUFFICIENT_POINTS", "INSUFFICIENT_POINTS"]);
    expect(plan.joins.map((j) => j.owner)).toEqual([owner(3)]);
  });
});
