import { describe, expect, it } from "vitest";
import {
  EMPTY_ROOT,
  buildEventsTree,
  buildStateTree,
  proveMembership,
  treeKey,
  verifyMembership,
  type BalanceEntry,
} from "./ledger-trees.js";

const balances: BalanceEntry[] = [
  { businessId: "biz-kibanda", membershipId: "mem-wanjiku", balance: 8 },
  { businessId: "biz-kibanda", membershipId: "mem-otieno", balance: 0 },
  { businessId: "biz-kibanda", membershipId: "mem-akinyi", balance: 120 },
  { businessId: "biz-salon", membershipId: "mem-kamau", balance: 3 },
  { businessId: "biz-salon", membershipId: "mem-njeri", balance: 70_000 },
];

describe("ledger trees", () => {
  it("gives the same roots whatever the input order", async () => {
    const a = await buildStateTree(balances);
    const b = await buildStateTree([...balances].reverse());
    expect(a.root).toBe(b.root);
    expect(a.root).toMatch(/^[0-9a-f]{64}$/);
    expect(a.root).not.toBe(EMPTY_ROOT);
  });

  it("uses the 32-zero-byte root for empty trees", async () => {
    expect((await buildStateTree([])).root).toBe(EMPTY_ROOT);
    expect((await buildEventsTree([])).root).toBe(EMPTY_ROOT);
  });

  it("proves a membership against the state root, through its shop subtree", async () => {
    const tree = await buildStateTree(balances);
    const proof = await proveMembership(tree, "biz-kibanda", "mem-akinyi");
    expect(proof.membership.key).toBe(treeKey("mem-akinyi").toString("hex"));
    expect(proof.shop.key).toBe(treeKey("biz-kibanda").toString("hex"));
    expect(proof.membership.value.balance).toBe(120);
    expect(verifyMembership(tree.root, proof)).toBe(true);
    // The JSON form is what the API serves, so it must survive a round trip.
    expect(verifyMembership(tree.root, JSON.parse(JSON.stringify(proof)))).toBe(true);
  });

  it("rejects a wrong balance, a wrong shop root or another state root", async () => {
    const tree = await buildStateTree(balances);
    const proof = await proveMembership(tree, "biz-salon", "mem-kamau");
    expect(
      verifyMembership(tree.root, { ...proof, membership: { ...proof.membership, value: { balance: 4 } } }),
    ).toBe(false);
    expect(verifyMembership(tree.root, { ...proof, shopRoot: EMPTY_ROOT })).toBe(false);
    const other = await buildStateTree(balances.map((b) => ({ ...b, balance: b.balance + 1 })));
    expect(verifyMembership(other.root, proof)).toBe(false);
  });

  it("changes the events root when any event changes", async () => {
    const events = [
      { eventId: "evt-1", type: "EARN" as const, membershipId: "mem-wanjiku", pointsDelta: 1 },
      { eventId: "evt-2", type: "REDEEM" as const, membershipId: "mem-akinyi", pointsDelta: -10 },
    ];
    const a = await buildEventsTree(events);
    const b = await buildEventsTree([...events].reverse());
    const c = await buildEventsTree([events[0], { ...events[1], pointsDelta: -9 }]);
    expect(a.root).toBe(b.root);
    expect(c.root).not.toBe(a.root);
  });

  it("refuses duplicate memberships and negative balances", async () => {
    await expect(buildStateTree([...balances, balances[0]])).rejects.toThrow(/duplicate/);
    await expect(
      buildStateTree([{ businessId: "biz-salon", membershipId: "mem-x", balance: -1 }]),
    ).rejects.toThrow(/non-negative/);
  });
});
