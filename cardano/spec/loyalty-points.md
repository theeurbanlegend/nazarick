# Loyalty points: CIP-113 module specification

> **Current design since 12 Dec 2026 (22:17).** It was set aside on 11 Dec for ledger checkpoints ([`ledger-checkpoints.md`](ledger-checkpoints.md), now archived on `archive/ledger-checkpoints`) and then brought back, with every action sent in batch transactions (§4, T B). The module was restored from `archive/cip113-positions`.

Status: **T0 complete: validators and tests, including mixed batches** (12 Dec 2026). The off-chain builder and the devnet end-to-end test are T1.
- Transaction shapes, the membership token, batching, contention and the Settings-held issuer key are verified on a Yaci devnet against IOG's CIP-113 core.
- The validator rules (§6) are checked by `aiken check` (§7).

Sources:
- the CIP-113 core and module docs;
- ContractsLibrary's Event-triggered assets spec (`docs/event-triggered-assets/spec.md` in `input-output-hk/contracts-library`);
- the library's CIP-113 deployment reference (`offchain/meshjs/e2e/src/cip113/deploy.ts`).

This module follows the Event-triggered assets structure:
- separate minting, transfer and third-party logic;
- the policy id resolved at runtime from the registry node;
- registration-only `publish`;
- PLB custody.

## 1. Summary

Merchant loyalty points are a **CIP-113 programmable token** custodied at the Programmable Logic Base (PLB). Ownership is the UTxO's inline **stake credential**, as in CIP-113.

- **Join** mints a customer's **membership token** for a campaign into a new position, usually together with their first points.
- **Earn** mints points into positions; **redeem** burns points from a position.
- **Every action is batched:** one transaction carries joins, earns and redemptions for many positions, with one net action per position. There is no immediate path.
- **Customer-initiated transfers are rejected:** points are non-transferable and merchant-specific.
- **v1 custody is keyless:**
  - Each customer's position is owned by a **placeholder credential** nobody holds a key for.
  - The CIP-113 transfer path, which needs the owner's signature, is therefore closed.
  - Every movement goes through the issuer's **third-party path**, under this module's rules.
- **v2 adds claim:** a one-time move of a customer's points to their own credential, signed by the customer.

## 2. Roles

| Role | Who | Key |
|---|---|---|
| Issuer | The JiraniPoints platform, acting on a merchant's instruction (the backend) | One platform issuer signing key, from env only; its hash lives in Settings (§3.4). Per-merchant keys are v2 |
| Customer (v1) | Wallet-less; identified by email or phone off-chain | None. Placeholder credential `blake2b_224(PLATFORM_OWNER_SALT ‖ customerId)`, used as a **VerificationKey** stake credential. The salt comes from env only |
| Customer (v2, claimed) | Has a CIP-30 wallet | Their own stake key |
| Settings admin | The platform | Owns the ContractsLibrary Settings instance (§3.4) |

## 3. State model

### 3.1 Token

- **One platform policy** `cip_policy`, registered once in the CIP-113 registry.
  - `cip_policy = issuance_mint(Script(minting_logic_hash), params_policy)`, from the core.
- **Campaign tag** = `blake2b_224(utf8(campaignId))`, 28 bytes. The campaign id is a uuid, not personal data.
- **Two asset names per campaign:**

| Asset | Name | Quantity |
|---|---|---|
| Points | `tag` (28 bytes) | the customer's points |
| Membership | `tag ‖ "m"` (29 bytes) | exactly 1 per position; minted at join, never burned |

### 3.2 Position

- **One position per (customer, campaign)**, at the PLB:
  - **Address:** payment credential = PLB script, stake credential = the customer's owner credential (inline).
  - **Value:** min-ADA + 1 membership + the points, with the points asset absent at 0.
  - **Datum:** inline `Constr0[]` (unit). The owner credential is the only state; v2 claim needs nothing more.
  - **No reference script.**
- **A position lives for good.**
  - The third-party path pairs every spent PLB input with an output at the same address. The core rejects spending a PLB input that no longer holds the policy (verified: a token-less shell is frozen).
  - The **membership token** keeps every position holding the policy, so a position with 0 points takes the next earn through T2. Its min-ADA is a **deposit, never stranded** (verified on the devnet).
- The min-ADA is the ledger minimum for a position holding both assets: **1,439,540 lovelace** on the devnet's parameters.

### 3.3 Registry node

Three **separate** logic scripts, each a Plutus V3 withdraw-0, in `validators/loyalty_points.ak`:
- **Why separate:** with one shared hash, the script couldn't tell which role the core invoked it in without inspecting the core withdrawals, an easy place to open a hole.
- **Cost:** one stake registration and deposit per script.

| Node field | Value |
|---|---|
| `minting_logic_script` | `loyalty_points.minting_logic` (a Script credential; a VerificationKey aborts registration) |
| `transfer_logic_script` | `loyalty_points.transfer_logic`, always rejects |
| `third_party_logic_script` | `loyalty_points.third_party_logic` |
| `unfracking_logic_script` | forbidden: empty vkey `VerificationKey(#"")` |
| `global_state_cs` | empty |

- **The stance is pinned at registration:** `minting_logic` is parameterised with the transfer and third-party script hashes and the PLB hash, and refuses to register a node with any other stance.
- **`publish` handlers:** each script accepts **only** its own stake-credential **registration** (`contracts_library/withdraw_zero.accept_registration`, as in the CIP-113 dummy module). Deregistration and every other certificate fail (I7).

### 3.4 Issuer key: ContractsLibrary Settings

- A ContractsLibrary **Settings** UTxO holds the issuer key hash.
  - `minting_logic` and `third_party_logic` read it as a **reference input** (`contracts_library/settings/utils.get_settings_datum`), as in the repo's `protocol_settings.ak` and `settings.ts`.
  - Its `current` is `LoyaltySettings { issuer: VerificationKeyHash }`, the single-field `Constr(0, [_])` shape the library's `settings_typed` validator requires.
  - It is separate from the gift card's Settings instance.
- **Rotation:** propose and then apply a new key in Settings. The token and registry node stay unchanged. Verified on the devnet: after rotation the new key mints and the old one fails.
- **Cost:** about 54,000 lovelace per transaction over a signature-only native script.

### 3.5 Script parameters

| Script | Parameters |
|---|---|
| `minting_logic` | `MintParams { registry_node_cs, plb, transfer_logic, third_party_logic, settings_policy, settings_token_name }` |
| `third_party_logic` | `ThirdPartyParams { registry_node_cs, settings_policy, settings_token_name }` |
| `transfer_logic` | none |

- **No script takes `cip_policy` as a parameter.** The policy id is derived from `minting_logic`'s hash, so the dependency would be circular.
- Each script **resolves the policy at runtime** from the registry node whose matching logic field is its own credential.
  - `minting_logic`: the node in the reference inputs, or in the outputs at registration.
  - `third_party_logic`: the node in the reference inputs.

## 4. Transactions

All transactions are **issuer-signed** and **issuer-funded**.

Common pieces:
- **Reference inputs:** the core protocol-params UTxO, our registry node and the Settings UTxO.
- **Core issuance withdrawals:** `issuance_logic` takes a redeemer Map `{ cip_policy → RefInput{ node_idx } }`.
- **Mint redeemer:** `IssuanceMintRedeemer{ params_idx }`.
- **Our `minting_logic` redeemer** is `Register`, `Earn`, `Redeem` or `Batch`. It only selects which rules apply; each mode is checked against the transaction's shape. The backend sends `Batch` for everything after registration; `Earn` and `Redeem` are the stricter single-purpose modes it grew from, and stay available.

| # | Transaction | Spent positions | Mint | Withdraw-0s | Outputs | Signed by |
|---|---|---|---|---|---|---|
| T0 | **Register** | — | registry node NFT only | `minting_logic` (`Register`) | registry node insert (`RegistryInsert{ key, minting_logic_script }`) with the pinned stance; stake registrations for the three logic scripts; reference-script UTxOs | Issuer |
| T1 | **Earn, join** (a batch entry) | none for this customer and campaign | +1 `tag‖m`, +n `tag` | `minting_logic` (`Earn`); core `issuance_logic` | one new position | Issuer |
| T2 | **Earn, top-up** (a batch entry) | the position (PLB, `BaseSpendRedeemer{ params_idx, wdrl_idx }`) | +n `tag` | PLG `ThirdPartyAct`; core `third_party` (`ThirdPartyRedeemer{ registry_node_idx, outputs_start_idx }`); `third_party_logic`; `minting_logic` (`Earn`); core `issuance_logic` | paired output: same owner and campaign, lovelace ≥ input, points q + n | Issuer |
| **TB** | **Earn batch** | any number of T2 positions | the sum of all entries | as T2 (as T1 if no position is spent) | the paired T2 outputs, plus the T1 outputs | Issuer |
| T3 | **Redeem** | exactly one position | −t `tag` (t = the campaign's reward threshold) | as T2, with `minting_logic` (`Redeem`) | paired output: same owner and campaign, lovelace ≥ input, points q − t (possibly 0; the membership stays) | Issuer |
| **T B** | **Mixed batch** | any number of positions | per asset, the **net** of all entries: Σ (points out − points in) over the spent positions, plus the points of each join; +1 `tag‖m` per join | as T2, with `minting_logic` (`Batch`) | a paired output per spent position (same owner and campaign, lovelace ≥ input, a different number of points), plus the join outputs | Issuer |
| T4 | **Owner transfer** | — | — | — | **Always rejected** (I3) | — |
| T5 | **Claim (v2)** | the placeholder position | — | as T2, without the mint ones | not in v1: §10 | Issuer **and** the new owner (required signer) |

Notes:
- **Batches mix joins, earns and redemptions, across campaigns.** A membership's queued events are merged off-chain into **one net entry** per batch; a membership whose events net to zero is left out, since a spent position must change.
- **The ledger nets the mint field per asset.** An earn of 5 and a redemption of 3 of the same campaign appear as a mint of +2. `Batch` therefore checks the mint against the sum of the per-position changes, never against a total.
- **A batch must mint or burn something.** `third_party_logic` requires a non-empty mint of the policy, so a batch whose entries cancel exactly in every asset can't be sent as built; the builder holds one entry back for the next batch.
- **Output order:**
  - The paired T2 outputs follow the ledger order of the spent positions, as one contiguous block starting at `outputs_start_idx`.
  - The T1 outputs go either all before that block or all after it (verified). An output placed inside the paired block fails the core.
- **`wdrl_idx`** is PLG's index among **all** script withdrawals, native-script ones included, in ledger (bytewise) order.
- **Which entry applies:** T2 when the customer has a position in the campaign (whatever its points, 0 included); T1 otherwise.
- **Traceability:** each transaction carries CIP-20 metadata under **label 674**: `{"msg": ["jp:evt:<eventId>", ...]}`, one entry per backend event in the transaction. These are uuids only. **No personal data**: no names, contacts, purchase amounts or references.

### 4.1 Batching and submission (backend; BUILDMAP §7)

- **Every event is queued** and sent in a mixed batch (T B) when the queue reaches `BATCH_MAX_ACTIONS`, or when `BATCH_MAX_AGE_MINUTES` has passed since the oldest queued event. Nothing is sent early: a redemption that needs queued points waits for their batch.
  - All events in a batch share its `txHash`.
  - A join with no points still creates the position (membership token only).
- **`BATCH_MAX_ACTIONS`:** at most about 80% of the largest batch that fits (§9.1), re-measured on the devnet at T1; 25 until then. `BATCH_MAX_AGE_MINUTES` defaults to 1440.
- **On failure** a batch's events go back in the queue (`NOT_SUBMITTED` with `errorCode`); earns are never marked `FAILED`. **On rollback** a confirmed batch that disappears is posted again.
- **One sequential submission queue** (first in, first out) carries **every** chain transaction.
  - **Why:** all merchants share the platform's signing wallet, so concurrent transactions would compete for the same fee UTxOs. That's a reliability issue, not a security one; the ledger already rejects double spends.
  - Verified: two unconfirmed transactions from one wallet conflict (`BadInputsUTxO`, no collateral), even with funds split across several UTxOs, because both builds pick the same change UTxO.
  - The queue also gives **at most one in-flight transaction per position**: an action on a position whose previous transaction is `PENDING` waits for `CONFIRMED`.
  - Queue timings (poll interval, retry limits) live in `backend/src/common/constants.ts`.
- **After each submit,** the builder must not reuse spent UTxOs. Mesh's provider cache keeps address queries for about 10 s: clear it (`clearVolatile`) or submit through the wallet.
- **v2 scaling:**
  - parallel submission, with a fee and collateral UTxO assigned per transaction (verified to work);
  - chaining on unconfirmed outputs (accepted by the node, not used in v1).

## 5. Invariants

- **I1:** points and membership are created only by an issuer-signed mint, and points are destroyed only by an issuer-signed redemption.
- **I2:** no v1 transaction changes a position's owner. **v2 exception:** Claim (T5), signed by the new owner.
- **I3:** owner-initiated (transfer-path) movements always fail. This holds for keyless owners (the core's ownership check) and for claimed owners (`transfer_logic` rejects).
- **I4:** the mint of `cip_policy` equals exactly the sum of the per-position changes:
  - points: Σ(out − in) per campaign;
  - membership: +1 per join.
  - No other asset name is minted.
- **I5 (no double satisfaction):**
  - In one transaction, each (owner, campaign) appears **at most once** among spent positions and at most once among output positions.
  - Every spent position continues to exactly one output.
  - In `Earn`, **no position decreases**; `Redeem` spends exactly one position. In `Batch`, positions may rise and fall together, and the mint must equal the sum of the per-position changes, so no points appear or vanish outside a position's own change.
- **I6:** every output holding `cip_policy` is a well-formed position:
  - at the PLB with an inline owner;
  - unit datum, no reference script;
  - exactly one membership unit, and one campaign.
  - A continuing position keeps at least its input's lovelace.
- **I7:** no path deregisters a logic script's stake credential: every `publish` accepts registration only.
- **I8:** the membership unit is never burned and never duplicated: a join mints exactly one into a new position.
- **Issuer-authorised, not chain-enforced:** how a batch's minted and burned points are split between positions (in a mixed batch, a burn from one position and a mint to another of the same campaign cancel in the mint field), and that a join doesn't duplicate a position the transaction doesn't spend. The issuer signs the whole batch; the chain can't know the intended split. The backend's event ledger is the source of these amounts.

## 6. Validator rules (C1, `lib/loyalty_points/`)

### Every withdraw handler except transfer

The issuer key from Settings (§3.4) is in `extra_signatories`.

### `minting_logic`

**`Register`:**
- exactly one governed node is created in the outputs, and its registry NFT is minted;
- the node's stance matches the parameters (§3.3);
- nothing under `cip_policy` is minted;
- no governed node is spent.

**`Earn` (`positions.valid_earn`):**
- spent and output positions are each unique by (owner, campaign);
- every spent position continues to an output with the same key, **more points** and at least its lovelace;
- every output position without a spent match is a **join**;
- the mint of `cip_policy` equals the sum of the increases, plus one membership unit per join, and nothing else;
- at least one output position.

**`Redeem` (`positions.valid_redeem`):**
- exactly one spent position and exactly one output position, with the same key;
- **fewer points**, at least the input's lovelace;
- the mint is exactly the decrease.

**`Batch` (`positions.valid_batch`):**
- spent and output positions are each unique by (owner, campaign);
- every spent position continues to an output with the same key, a **different number of points** and at least its lovelace;
- every output position without a spent match is a **join**;
- the mint of `cip_policy` equals, per asset, the sum of the per-position changes plus each join's points, plus one membership unit per join, and nothing else. Assets that net to zero are absent from the mint;
- at least one output position.

Position parsing (`positions.position`) aborts on any output holding `cip_policy` that isn't a well-formed position (I6).

### `third_party_logic`

- **Issuer signature, and a non-empty mint of `cip_policy`.**
- **Why that's enough:** the core's issuance mint can't run without `minting_logic`, which checks every position in the transaction. A third-party spend with no mint (moving, sweeping or re-owning a position) always fails.

### `transfer_logic`

Always fails (I3).

### `publish`, all three

Registration only (I7).

## 7. Tests (`aiken check`, `lib/loyalty_points/logic.test.ak` and `validators/loyalty_points.ak`)

**Pass:**
- T0 register with the pinned stance;
- T1 join with points, and without;
- T2 top-up;
- T2 top-up after a full redemption;
- an earn batch mixing joins, top-ups and two campaigns;
- `third_party_logic` with the issuer and a mint;
- T3 partial redemption;
- T3 full redemption keeping the membership;
- registration for each script.

**Fail:**
- **Authorisation:**
  - earn, redeem or third-party without the issuer's signature;
  - signed by a key rotated out of Settings;
  - no Settings reference.
- **Registration:**
  - a node with another transfer logic;
  - registering while minting points.
- **Third party without a mint:**
  - an unchanged re-creation;
  - a sweep of a position's lovelace.
- **Owner change:** on earn or redeem (I2).
- **Quantities (I4):**
  - points added without a mint, or beyond it;
  - a burn larger than the decrease;
  - a redeem that increases;
  - an earn that decreases;
  - a position losing lovelace.
- **Custody (I6):**
  - points sent outside the PLB;
  - a position with another datum.
- **Membership (I8):**
  - burned with the position;
  - points without a membership unit;
  - two units at join;
  - a join beside an existing position;
  - one output mixing two campaigns.
- **Batches (I5):**
  - two positions in one redemption;
  - same-owner positions combined into one output;
  - a join split across two outputs;
  - owners swapped;
  - one customer credited from another;
  - a matching total with a decreasing position;
  - a spent position missing from the outputs.
- **Mixed batches (`Batch`):**
  - accepted: an earn and a redemption of one campaign netting to a mint, and to a burn; a join, earns and a redemption across two campaigns; one campaign netting to zero beside a join;
  - net mint: the gross earn minted instead of the net; less than the net; no mint at all; netting across two campaigns;
  - per-position matching: one output for two spent positions; a spent position with no output; a position split across two outputs; a position continued under another owner; a position spent unchanged; a position losing lovelace; points sent outside the PLB;
  - membership token: two units for one join; a join without one; a unit minted for an existing position; a unit burned with its position; a redemption stripping the unit; a join beside the same customer's position;
  - no issuer signature; no positions.
- **Transfer and certificates:**
  - any owner transfer;
  - deregistration of each script.

**Devnet end-to-end (T1):** the single-purpose draft is at `cardano/devnet/test/loyalty-points.e2e.test.ts`. It covers:
- register;
- a batch with a join and a top-up;
- redeem to 0;
- a top-up after it;
- an owner transfer, which is rejected.

## 8. Off-chain interface (used by the backend's chain adapter)

Exported from the `cardano/off-chain` package:

```ts
ownerCredential(salt: string, customerId: string): string   // placeholder stake key hash (hex, 28 bytes)
campaignTag(campaignId: string): string                     // points asset name (hex, 28 bytes); membership = tag + "6d"
buildBatchTx(actions: { owner: string; campaignTag: string; delta: number; eventIds: string[] }[]): Promise<{ txCbor: string; txHash: string }>
readHolding(customerId: string, campaignTag: string): Promise<{ quantity: number; utxo: string } | null>
```

- **`buildBatchTx` builds one mixed batch (T B).** The backend merges each membership's events into one net `delta` first, so each (owner, campaign) appears once. A positive or zero `delta` on a membership with no position is a join. Built at T1.
- The builder signs with the issuer key and returns the signed CBOR. The backend's `ChainAnchor.buildBatchTx` maps onto it, then submits through its `BlockchainProvider` and its submission queue (§4.1).
- **`readHolding`** reads the position from the chain for `getTokenHolding`.

## 9. Deployment

1. **Deploy the CIP-113 core** (registry, PLB, PLG, delegates, protocol params, issuance) with ContractsLibrary's reference deployment. Do it on the **devnet** first, then **preprod**. No reusable preprod deployment exists.
2. **Launch the loyalty Settings instance** holding the issuer key hash.
3. **Register this module (T0):** stake-register the three logic scripts, insert the registry node, and publish the reference scripts.
4. **Record** the script hashes, `cip_policy`, the registry node and the Settings instance in the README.

### 9.1 Costs

Measured on the devnet (11 Dec 2026) with the core scripts attached inline and **native-script module logic**. This is a lower bound: our Plutus logic is re-measured at C2. Confirm on preprod at C3.

| Item | Lovelace |
|---|---|
| CIP-113 core deployment | 35,307,562 (12,000,000 stake deposits, 21,000,000 locked in genesis UTxOs, about 2,300,000 fees). Reference-script UTxOs for the 10 core scripts would add about 78,200,000 (estimate) |
| Module registration | 3 stake registrations: 6,501,519 (6,000,000 deposits); registry node insert: 2,355,655 (2,000,000 locked in the node) |
| Earn batch fee ≈ F + m·n | all top-ups: F 490,356, m 30,277; mixed joins and top-ups: F 499,463, m 22,165. A join adds about 14,600, a top-up about 30,300. Linear in n |
| Largest batch | all top-ups: n = 41 (16,225 B); mixed: n = 46. The transaction size limit binds first; reference scripts would remove about 6 KB |
| Redeem (T3), alone | 519,309 |
| Position deposit (min-ADA, membership + points) | 1,439,540, refundable in principle, never stranded |
| Settings read | about +54,000 per transaction |

Our Plutus logic, from `aiken check`:
- `minting_logic` costs about 600k mem / 191M steps for a single join, and about 250k mem per extra position;
- `third_party_logic` is flat, at about 456k mem.

That suggests m rises by roughly 20,000 lovelace, and the memory budget then binds before size (an estimated n ≈ 30). Both are to be confirmed at T1.

## 10. Open questions

- **v2 claim:**
  - With the membership token, a claim must move the points **and** the membership to a new position under the customer's credential.
  - The paired output stays at the placeholder address, so the placeholder position becomes token-less, and the core then freezes it. Its min-ADA would be stranded once per claim.
  - Confirm the deployed core accepts a third-party action that moves points without changing the total amount: the CIP text and the implementation docs disagree.
- **v2:** per-merchant issuer keys; a fee-UTxO pool for parallel submission; reference scripts for the core, to raise the batch size and lower F.
- **Optimisation (T1):** `valid_earn` and `valid_batch` match positions with list scans, which is O(n²). Sorting or indexing them may cut our per-position cost.
