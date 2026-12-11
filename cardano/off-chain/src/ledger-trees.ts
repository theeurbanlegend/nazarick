// Off-chain Merkle Patricia Forestry trees for the ledger checkpoints
// (cardano/spec/ledger-checkpoints.md §4). The state tree has two levels:
// one subtree per shop (membership -> balance) under a top tree
// (shop -> subtree root). Keys are hashes of internal IDs and values are
// integers, so no personal data reaches a root or a proof.
import { Proof, Trie } from "@aiken-lang/merkle-patricia-forestry";
import blake from "blakejs";

/** The root of an empty trie, as the validator's genesis header uses it. */
export const EMPTY_ROOT = "00".repeat(32);

/** One inclusion proof, in the JSON form of @aiken-lang/merkle-patricia-forestry. */
export type MpfProof = object[];

/** Mirrors `BalanceProof` (minus the API fields) in docs/api/openapi.yaml. */
export interface MembershipProof {
  shopRoot: string;
  shop: { key: string; proof: MpfProof };
  membership: { key: string; value: { balance: number }; proof: MpfProof };
}

export interface BalanceEntry {
  businessId: string;
  membershipId: string;
  balance: number;
}

export type LedgerEventType = "EARN" | "REDEEM" | "ADJUSTMENT";

export interface EventEntry {
  eventId: string;
  type: LedgerEventType;
  membershipId: string;
  pointsDelta: number;
}

export interface StateTree {
  /** `state_root` for the checkpoint header (hex). */
  readonly root: string;
  readonly top: Trie;
  readonly shops: ReadonlyMap<string, Trie>;
  readonly balances: ReadonlyMap<string, number>;
}

export interface EventsTree {
  /** `events_root` for the checkpoint header (hex). */
  readonly root: string;
  readonly trie: Trie;
}

/** blake2b_256 of an ID's UTF-8 bytes: the tree key for a business, membership or event. */
export function treeKey(id: string): Buffer {
  return Buffer.from(blake.blake2b(Buffer.from(id, "utf8"), undefined, 32));
}

function rootOf(trie: Trie): string {
  return trie.hash ? trie.hash.toString("hex") : EMPTY_ROOT;
}

// Minimal canonical CBOR for the leaf values (spec §4.1, §4.2).
function head(major: number, n: number): Buffer {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  if (n < 0x100) return Buffer.from([(major << 5) | 24, n]);
  if (n < 0x10000) {
    const b = Buffer.alloc(3);
    b[0] = (major << 5) | 25;
    b.writeUInt16BE(n, 1);
    return b;
  }
  if (n < 0x100000000) {
    const b = Buffer.alloc(5);
    b[0] = (major << 5) | 26;
    b.writeUInt32BE(n, 1);
    return b;
  }
  const b = Buffer.alloc(9);
  b[0] = (major << 5) | 27;
  b.writeBigUInt64BE(BigInt(n), 1);
  return b;
}

function cborInt(v: number): Buffer {
  if (!Number.isSafeInteger(v)) throw new RangeError(`not a safe integer: ${v}`);
  return v >= 0 ? head(0, v) : head(1, -1 - v);
}

function cborText(s: string): Buffer {
  const bytes = Buffer.from(s, "utf8");
  return Buffer.concat([head(3, bytes.length), bytes]);
}

function cborBytes(bytes: Buffer): Buffer {
  return Buffer.concat([head(2, bytes.length), bytes]);
}

function cborArray(items: Buffer[]): Buffer {
  return Buffer.concat([head(4, items.length), ...items]);
}

/** The state-tree leaf value: a membership's balance as a CBOR unsigned integer. */
export function balanceValue(balance: number): Buffer {
  if (!Number.isSafeInteger(balance) || balance < 0) {
    throw new RangeError(`balance must be a non-negative integer, got ${balance}`);
  }
  return cborInt(balance);
}

function eventValue(e: EventEntry): Buffer {
  return cborArray([
    cborText(e.type),
    cborBytes(treeKey(e.membershipId)),
    cborInt(e.pointsDelta),
  ]);
}

function assertUnique(ids: string[], what: string): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) throw new Error(`duplicate ${what}: ${id}`);
    seen.add(id);
  }
}

/** Builds both levels of the state tree. Same balances in any order give the same root. */
export async function buildStateTree(balances: BalanceEntry[]): Promise<StateTree> {
  assertUnique(
    balances.map((b) => b.membershipId),
    "membershipId",
  );
  const byShop = new Map<string, BalanceEntry[]>();
  for (const b of balances) {
    const list = byShop.get(b.businessId) ?? [];
    list.push(b);
    byShop.set(b.businessId, list);
  }
  const shops = new Map<string, Trie>();
  for (const [businessId, entries] of byShop) {
    shops.set(
      businessId,
      await Trie.fromList(
        entries.map((e) => ({
          key: treeKey(e.membershipId),
          value: balanceValue(e.balance),
        })),
      ),
    );
  }
  const top = await Trie.fromList(
    [...shops].map(([businessId, trie]) => ({ key: treeKey(businessId), value: trie.hash })),
  );
  const recorded = new Map(balances.map((b) => [b.membershipId, b.balance]));
  return { root: rootOf(top), top, shops, balances: recorded };
}

/** Builds the tree of one checkpoint's events. */
export async function buildEventsTree(events: EventEntry[]): Promise<EventsTree> {
  assertUnique(
    events.map((e) => e.eventId),
    "eventId",
  );
  const trie = await Trie.fromList(
    events.map((e) => ({ key: treeKey(e.eventId), value: eventValue(e) })),
  );
  return { root: rootOf(trie), trie };
}

/** Both proofs for one membership's balance, in the shape of `BalanceProof`. */
export async function proveMembership(
  tree: StateTree,
  businessId: string,
  membershipId: string,
): Promise<MembershipProof> {
  const shop = tree.shops.get(businessId);
  if (!shop) throw new Error(`no shop subtree for business ${businessId}`);
  const balance = tree.balances.get(membershipId);
  if (balance === undefined) throw new Error(`membership ${membershipId} is not in this tree`);
  const membershipKey = treeKey(membershipId);
  const shopKey = treeKey(businessId);
  const membershipProof = await shop.prove(membershipKey);
  const shopProof = await tree.top.prove(shopKey);
  return {
    shopRoot: rootOf(shop),
    shop: { key: shopKey.toString("hex"), proof: shopProof.toJSON() as MpfProof },
    membership: {
      key: membershipKey.toString("hex"),
      value: { balance },
      proof: membershipProof.toJSON() as MpfProof,
    },
  };
}

/**
 * Checks a membership proof against a state root. The shop root is
 * recomputed from the membership proof rather than trusted, and must also
 * match the proof's stated `shopRoot`.
 */
export function verifyMembership(stateRoot: string, proof: MembershipProof): boolean {
  try {
    const shopRoot = Proof.fromJSON(
      Buffer.from(proof.membership.key, "hex"),
      balanceValue(proof.membership.value.balance),
      proof.membership.proof,
      // The declarations mark `key` as required; the library treats it as optional.
    ).verify(true, undefined);
    if (!shopRoot || shopRoot.toString("hex") !== proof.shopRoot) return false;
    const root = Proof.fromJSON(
      Buffer.from(proof.shop.key, "hex"),
      shopRoot,
      proof.shop.proof,
    ).verify(true, undefined);
    return !!root && root.toString("hex") === stateRoot;
  } catch {
    return false;
  }
}
