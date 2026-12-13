# Ledger checkpoints: specification

> **Superseded on 12 Dec 2026 (22:17)** by per-customer CIP-113 points tokens in batch transactions ([`loyalty-points.md`](loyalty-points.md)). This design was built, deployed on preprod and measured; it's archived on the branch `archive/ledger-checkpoints`. Why it was replaced: the PRD, "Chain cost and the chain model".

Status: **K2 complete** (11 Dec 2026).
- §2–§4 and §6's proof shape are decided, and the costs (§8) are measured on the devnet.
- The K1 validator is written (`validators/checkpoint.ak`).
- Left for K2: the exact off-chain TypeScript types (§6).

Replaces [`loyalty-points.md`](loyalty-points.md) (per-customer CIP-113 positions). Why: PRD, "Chain cost and the checkpoint model".

---

## 1. Purpose and trust boundary

The loyalty ledger (balances and events) lives in the backend database. Its state is **checkpointed** to Cardano: each checkpoint is one transaction that replaces a single state UTxO's datum with a new header carrying Merkle roots of all balances and of the events since the previous checkpoint.

What Cardano guarantees in v1:
- checkpoints are **append-only**: each one extends the previous, with `epoch + 1` and a hash link, signed by the issuer;
- checkpoints are **public, timestamped and ordered**: nobody can backdate, reorder or replace one;
- any customer can **verify** their balance against the current state root with a proof (<1 KB).

What it does not guarantee in v1: that each stamp was legitimate (the issuer signs the whole checkpoint), or that a merchant honours its points. Self-custody exit and merchant-led recovery are v2 (§9).

---

## 2. Actors and keys

| Actor | Holds | Does |
|---|---|---|
| Issuer (platform backend) | the issuer signing key (env only) | builds and signs every checkpoint |
| Settings UTxO (ContractsLibrary) | the issuer key hash, identified by its Settings NFT | read by the validator as a **reference input**; rotating the key = updating Settings |
| Customer | nothing on-chain in v1 | verifies proofs; in v2 claims to a wallet |

**Settings:**
- The Settings datum's `current` is `IssuerSettings { issuer: VerificationKeyHash }`, encoded `Constr0[issuer]`. That is the single-field shape the library's `settings_typed` validator requires.
- The validator finds the genuine Settings UTxO among the **reference inputs** by its NFT, using `contracts_library/settings/utils.get_settings_datum` with `has_nft_strict`.
- The NFT's policy and asset name are **validator parameters**, so a look-alike UTxO without the NFT is ignored.
- This follows the pattern of the `cardano-init --contracts-library` template (since removed with its gift-card example), proven on the devnet in round 1, rotation included (`tmp/sm-findings.md` §11).

---

## 3. On-chain state

### 3.1 Thread token (the `checkpoint` validator's `mint` handler)

- **Implementation:** `validators/checkpoint.ak` is **one script with a `mint` and a `spend` handler**. The thread-token policy id **is** the script hash, and the state address is `Script(that hash)`.
  - **Why one script:** the policy has to check that the token lands at the state address, and the validator has to know the policy id. As two scripts, each would need the other's hash as a parameter, which is circular.
- **Parameters:** `seed: OutputReference`, `settings_policy`, `settings_token_name`.
- One-shot: minting is valid only in the transaction that spends `seed`.
- **Init checks:**
  - the issuer signs (R1);
  - exactly one token is minted, asset name **`"jp-state"`**;
  - it is sent to the script address with only ADA beside it, and the genesis datum (§3.2) inline.
- **Never burned** in v1: any burn fails.
- The token marks the one genuine state UTxO. Anything else at the script address is ignored by off-chain code.

### 3.2 Datum: `CheckpointHeader` (inline)

| Field | Type | Meaning |
|---|---|---|
| `epoch` | Int | 0 at genesis, then 1, 2, 3, … |
| `prev_header_hash` | ByteArray (32) | `blake2b_256(cbor.serialise(previous header))`; 32 zero bytes at genesis |
| `state_root` | ByteArray (32) | MPF root of all balances (§4.1) |
| `events_root` | ByteArray (32) | MPF root of this checkpoint's events (§4.2) |
| `attestations_root` | ByteArray (32) | **Reserved for v2** merchant attestations (§9); the empty root in v1. Reserved now so v2 doesn't change the datum type |
| `posted_at` | Int (POSIX ms) | when the checkpoint was posted; used by the v2 recovery timeout |

**Genesis header:**
- `epoch = 0`;
- `prev_header_hash` and the three roots are all **32 zero bytes**, the empty MPF trie's root (`null_hash`);
- `posted_at` lies inside the init transaction's validity range, so both bounds must be set.

**Header hash:** `blake2b_256(serialise_data(header))`, the on-chain builtin's CBOR of the datum as `Data`. Off-chain code must produce the same bytes. This is checked on the devnet; see `tmp/sm-findings.md` §14.

### 3.3 Validator: `checkpoint` (spend), redeemer `Advance`

A spend of the state UTxO is valid only if **all** of these hold:

| Rule | Check |
|---|---|
| **R1 issuer** | The transaction is signed by the issuer key hash read from the Settings UTxO in the reference inputs (identified by its NFT) |
| **R2 own input is the state** | The input being validated holds the thread token. Exactly one input from this script address in the transaction (prevents double satisfaction) |
| **R3 continuing output** | Exactly one output to this script address; it holds the thread token and only ADA besides it; lovelace not decreased |
| **R4 inline datum** | The continuing output has an inline `CheckpointHeader` |
| **R5 epoch** | `new.epoch == old.epoch + 1` |
| **R6 hash link** | `new.prev_header_hash == blake2b_256(cbor.serialise(old))` |
| **R7 time** | `new.posted_at` lies within the transaction's validity range, and `new.posted_at > old.posted_at` |
| **R8 token supply** | The transaction mints or burns nothing under the thread-token policy |

**Junk UTxOs** (anything sent to the script address without the thread token):
- Spending one always fails (R2), and the state can't be spent alongside one, because only one script input is allowed.
- They are harmless, and off-chain code ignores them. Their ADA is locked for good.

The validator does **not** check the roots' contents. That is the v1 trust boundary (§1).

---

## 4. Off-chain trees (backend + `cardano/off-chain/`)

Built with `@aiken-lang/merkle-patricia-forestry`. Same events ⇒ same roots (MPF is order-independent).

### 4.1 State tree (two levels)

- **Shop subtree**, one per business: key = `blake2b_256(membershipId)`, value = the **CBOR unsigned integer** encoding of the membership's **balance as of this checkpoint** (never negative) = sum of `pointsDelta` over its events in checkpoints `≤ epoch`.
- **Top tree:** key = `blake2b_256(businessId)`, value = the shop subtree's root (32 raw bytes).
- `state_root` = top tree root. A membership proof is two MPF proofs: membership ∈ shop subtree, shop root ∈ top tree.
- No personal data: keys are hashes of internal IDs; values are integers.

### 4.2 Events tree

- key = `blake2b_256(eventId)`; value = CBOR array `[type, blake2b_256(membershipId), pointsDelta]`, where `type` is the text `EARN`, `REDEEM` or `ADJUSTMENT` and `pointsDelta` is a signed integer.
- Lets a merchant audit exactly which events a checkpoint covered.

### 4.3 Persistence

**Decision for v1: rebuild** the trees deterministically from the database at each checkpoint, and keep only the latest confirmed checkpoint's trees in memory, to serve proofs.
- This is simple and needs no snapshot tables. The build time is measured in checklist §8.3.
- If it grows too slow, keep a snapshot per checkpoint (v2).
- Proofs are only served for the latest **confirmed** checkpoint.

### 4.4 The chain is the authority on the header chain

Before building a checkpoint, the backend reads the live state UTxO (`ChainAnchor.chainHead`) and compares it with the last checkpoint its database confirmed:

| Chain head vs. database | What the backend does |
|---|---|
| Same epoch, same header hash | Builds the next checkpoint as usual |
| Same content as the checkpoint being built (only `posted_at` differs) | That checkpoint already landed from an attempt whose hash was lost: it is recorded as submitted with the on-chain hash |
| Chain ahead (a lost or restored database, or a new instance on an existing ledger) | **Adopts** the head: records it as a confirmed checkpoint with `adopted = true`, and renumbers the pending checkpoint to follow it. Its roots are unchanged, because the adopted checkpoint carries no events in this database |
| Exactly one epoch behind, at the header our latest confirmed checkpoint links to | A **rollback** dropped that checkpoint after we counted it confirmed. It goes back to `NOT_SUBMITTED` (`ROLLED_BACK`) and is posted again with the same epoch and roots; its events stay confirmed, because their points may already be spent. The checkpoint built on top of it is set aside and its events go back in the queue |
| Chain behind otherwise, or a different header at the same epoch | **Holds** with `LEDGER_DIVERGED` and logs an error. The hold is not counted as an attempt, so no earns are failed. Following could link onto history the operator does not control: a wrong network, a wrong deployment record, or a second instance writing to the same ledger |

The chain holds roots only, so adoption restores the header chain, not balances. Balances from before come back only with a database backup. No proof is served while the latest confirmed checkpoint is an adopted one, because its state root cannot be rebuilt here; proofs resume with the instance's first own checkpoint.

Proven on preprod (11 Dec 2026): a reset database adopted epoch 1 and posted epoch 2; the proof was verified against the on-chain root.

---

## 5. Tests

### `aiken check` (K1)

Positive:
- [x] init: thread token minted once, sent to the script with the genesis datum
- [x] `Advance` from epoch N to N + 1 with all rules satisfied

Negative (each must fail):
- [x] not signed by the issuer (R1); signed by another key; Settings reference input missing; a fake Settings UTxO without the NFT
- [x] spending a UTxO at the script address without the thread token (R2); two script inputs in one transaction
- [x] thread token sent elsewhere; two continuing outputs; extra tokens in the continuing output; lovelace decreased (R3)
- [x] datum hash instead of inline datum (R4)
- [x] `epoch + 2`; same epoch (R5)
- [x] wrong `prev_header_hash` (R6)
- [x] `posted_at` outside the validity range; `posted_at` not after the previous one (R7)
- [x] a second thread token minted; the thread token burned (R8); the one-shot policy without spending its `OutputReference`

### Devnet end-to-end (K2)

init → checkpoint 1 → checkpoint 2 → each R1–R8 violation rejected by the node → a membership proof built off-chain verifies against the `state_root` read from the chain.

Done in `cardano/off-chain/src/ledger.integration.test.ts` (runs under `just -f cardano/Justfile test-integration`):
- [x] Settings launch, init, reference script, checkpoints 1 and 2 by reference script; the on-chain header equals the one built
- [x] `buildCheckpointTx` refuses a header that does not follow the on-chain one (epoch, `prev_header_hash`) before building; Mesh's local evaluation refuses a stranger's signature and a stale `posted_at`
- [x] Built without evaluation and submitted, the node refuses with `PlutusFailure`: R1 stranger's signature, R1 Settings not referenced, R2 a token-less UTxO at the script spent, R3 token sent to a key address, R4 datum by hash, R5 epoch + 2, R6 wrong `prev_header_hash`, R7 `posted_at` equal to the previous, R8 a second thread token minted
- [x] A proof verifies against the `state_root` read from the chain; a forged balance and an older root do not

The other §5 cases are covered by `aiken check`. Of those, a fake Settings UTxO, two script inputs and a burned token were also refused by the node in the preflight (§8). Two continuing outputs, extra tokens and decreased lovelace are tested by `aiken check` only.

---

## 6. Off-chain interface (`cardano/off-chain/`)

Settled at K2. The trees and header helpers are pure and also ship as CommonJS under the `nazarick-off-chain/ledger` subpath, for the backend. The chain builders need Mesh and are ESM only (`nazarick-off-chain`). Every builder returns an **unsigned** Mesh `BuiltTx`; the issuer wallet signs it, so no key ever passes through these functions.

```ts
type OutRef = { txHash: string; outputIndex: number };
type CheckpointHeader = { epoch: number; prevHeaderHash: string; stateRoot: string; eventsRoot: string; attestationsRoot: string; postedAt: number };
type LedgerDeployment = { seedUtxo: OutRef; settings: SettingsRef; genesisPostedAt: number; referenceScript?: OutRef };
type LedgerInput = { provider: IFetcher & ISubmitter; network: NetworkInput; wallet: TxWallet /* the issuer */ };

// chain (ledger-chain.ts)
launchIssuerSettings(input: LedgerInput & { applyDelay?: number }): Promise<{ built: BuiltTx; deployment: SettingsDeployment }>;
buildInitTx(input: LedgerInput & { settings: SettingsRef; postedAt: number }): Promise<{ built: BuiltTx; deployment: LedgerDeployment; script: LedgerScript; genesis: CheckpointHeader }>;
readStateDatum(fetcher: IFetcher, deployment: LedgerDeployment, network: NetworkInput): Promise<{ utxo: UTxO; header: CheckpointHeader }>;
class LedgerCheckpoints {
  constructor(input: LedgerInput & { deployment: LedgerDeployment });
  genesisHeader(): CheckpointHeader;
  readState(): Promise<{ utxo: UTxO; header: CheckpointHeader }>;
  buildReferenceScriptTx(address?: string): Promise<BuiltTx>;      // default: the issuer's address
  buildCheckpointTx(header: CheckpointHeader): Promise<BuiltTx>;   // throws StateMismatchError if header does not follow the on-chain one
}

// backend signer (node.ts, `nazarick-off-chain/node`): loads deployments/ledger.<network>.json,
// checks the mnemonic is the Settings issuer, builds and signs; the backend submits
createLedgerSigner(config: { network: "preview" | "preprod" | "mainnet"; demeterApiKey: string; mnemonic: string[] }): Promise<LedgerSigner>;
type LedgerSigner = { issuerAddress: string; genesisHeader(): CheckpointHeader; buildCheckpointTx(header: CheckpointHeader): Promise<{ txCbor: string; txHash: string }> };

// header (ledger-header.ts)
genesisHeader(postedAt: number): CheckpointHeader;
encodeHeaderDatum(h: CheckpointHeader): Buffer;      // Plutus-canonical CBOR, as serialise_data
headerHash(h: CheckpointHeader): string;             // blake2b_256 of that CBOR: the next prev_header_hash
decodeHeaderDatum(cborHex: string): CheckpointHeader | null;

// trees (ledger-trees.ts)
buildStateTree(balances: Array<{ businessId: string; membershipId: string; balance: number }>): Promise<StateTree>;
buildEventsTree(events: Array<{ eventId: string; type: "EARN" | "REDEEM" | "ADJUSTMENT"; membershipId: string; pointsDelta: number }>): Promise<EventsTree>;
proveMembership(tree: StateTree, businessId: string, membershipId: string): Promise<MembershipProof>;
verifyMembership(stateRoot: string, proof: MembershipProof): boolean;
type MembershipProof = { shopRoot: string; shop: { key: string; proof: object[] }; membership: { key: string; value: { balance: number }; proof: object[] } };
```

Validity range: a checkpoint transaction is valid from `postedAt − 30 s` (rounded down to a slot) to `postedAt + 5 min`. The upper bound stays under the backend's confirmation timeout, so a transaction the backend gives up on can no longer land after it is rebuilt.

**Decided 11 Dec (20:49): (a), contract widened.** `BalanceProof` in `docs/api/openapi.yaml` now carries both levels: `shopRoot`, `shop: { key, proof }` (shop root ∈ `stateRoot`) and `membership: { key, value: { balance }, proof }` (balance ∈ `shopRoot`), each `proof` in the JSON form of @aiken-lang/merkle-patricia-forestry. `MembershipProof` must serialise to exactly that shape. Per-shop subtrees stay, for audits and v2 recovery.

---

## 7. Deployment (K3, preprod)

1. Settings UTxO with the issuer key hash (template from round 1).
2. Init transaction: mint the thread token, lock it with the genesis datum.
3. A reference-script UTxO for the validator, at an issuer-controlled address (§8).
4. README: thread-token policy ID, validator script hash and address, Settings NFT, genesis transaction hash.

Done on preprod (11 Dec 2026) with `just -f cardano/off-chain/Justfile ledger-deploy`. The record is in `cardano/off-chain/deployments/ledger.preprod.json` and the IDs are in the root README. Settings `applyDelay` is 0: a delay would not stop someone holding the issuer key, who could rotate it anyway.

---

## 8. Costs

From checklist §8 (round 3); fill in at K0:

| Item | Lovelace |
|---|---|
| Init (thread token + genesis) | fee 314,015; locks 1,719,690 in the state UTxO |
| One checkpoint, validator inline | 323,071 (3,231 B; ≈295k mem / 118M steps) |
| One checkpoint, validator by reference script | **254,855** (796 B; ≈318k mem / 126M steps) |
| Reference-script UTxO deposit | 11,520,630 (applied script 2,466 B), plus a 276,029 fee |
| On-chain proof check (stretch) | not measured |

- Measured on the devnet, 11 Dec 2026; confirm on preprod at K3.
- **The checkpoint fee doesn't depend on tree size:** roots of 10, 1,000 and 100,000 leaves gave the same fee (±411 lovelace of ExUnits noise).
- **Trees** (`@aiken-lang/merkle-patricia-forestry` 1.3.1):

| Leaves | Shops | Full state-tree build | Proof size, both levels |
|---|---|---|---|
| 10,000 | 100 | 4.4 s | median 605 B, max 779 B |
| 100,000 | 1,000 | 44 s | 772 B |

- The same inputs always give the same root.
- **Submit to confirmation:** about 0.86 s on the devnet (1 s blocks). On preprod, expect about a minute at depth 2–3.

---

## 9. v2 hooks (not built in v1)

- **Claim to self-custody:** a transaction proves a membership's balance against `state_root` and mints CIP-113 tokens to the customer's own wallet. Replay protection keyed by membership (not leaf hash); the next checkpoint records the balance as claimed. The backend locks the balance when a claim is requested.
- **Merchant attestations:** merchants sign `(businessId, epoch, shop subtree root)` off-chain; the operator commits their root in `attestations_root`. Checked only on the recovery path.
- **Recovery:** if no checkpoint is posted for `T` after `posted_at`, or a shop is skipped for `N` checkpoints, a merchant can prove its subtree and move it into its own UTxO; customers then claim against that.
- **Data availability:** operator, merchant, an independent archive, and customers' proof receipts.

---

## 10. Open questions

- ~~Settings identification and datum field~~: decided (§2).
- ~~Thread-token asset name; junk-UTxO policy~~: decided (§3.1, §3.3).
- ~~Rebuild versus snapshot~~: rebuild in v1 (§4.3).
- ~~Value encodings for both trees~~: decided (§4.1, §4.2).
- ~~The `BalanceProof` shape against the two-level tree (§6).~~ Decided: contract widened.
- **Decided: deploy the validator as a reference script.**
  - It saves ≈68,000 lovelace per checkpoint, so the 11.52 ADA deposit is repaid after ≈170 checkpoints.
  - Park it at an **issuer-controlled address**, not at the checkpoint script address, where its ADA could never be recovered (R2 refuses any spend of a script UTxO without the thread token).
- Rebuild time grows linearly (≈0.44 ms per membership). If 44 s per checkpoint at 100,000 memberships becomes a problem, switch to a snapshot per checkpoint (§4.3).
