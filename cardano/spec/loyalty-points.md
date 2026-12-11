# Loyalty points: CIP-113 module specification

Status: **C0 complete** (11 Dec 2026). Transaction shapes, shell behaviour, contention and the Settings-held issuer key are verified on a Yaci devnet against IOG's CIP-113 core.

Sources: the CIP-113 core and module docs, ContractsLibrary's Event-triggered assets spec (`docs/event-triggered-assets/spec.md` in `input-output-hk/contracts-library`), and the library's CIP-113 deployment reference (`offchain/meshjs/e2e/src/cip113/deploy.ts`). This module follows the Event-triggered assets structure: separate minting, transfer and third-party logic; registry node insertion; PLB custody.

## 1. Summary

Merchant loyalty points are a **CIP-113 programmable token** custodied at the Programmable Logic Base (PLB). Ownership is the UTxO's inline **stake credential**, as in CIP-113.

- **Earn** mints points into a customer's position.
- **Redeem** burns them from the position.
- **Customer-initiated transfers are rejected:** points are non-transferable and merchant-specific.
- **v1 custody is keyless:**
  - Each customer's position is owned by a **placeholder credential** nobody holds a key for.
  - The CIP-113 transfer path, which needs the owner's signature, is therefore closed.
  - Every movement goes through the issuer's **third-party path**, under this module's rules.
- **v2 adds claim:** a one-time move of a customer's points to their own credential, signed by the customer.

## 2. Roles

| Role | Who | Key |
|---|---|---|
| Issuer | The JiraniPoints platform, acting on a merchant's instruction (the backend) | One platform issuer signing key, from env only. Per-merchant keys are v2 |
| Customer (v1) | Wallet-less; identified by email or phone off-chain | None. Placeholder credential `blake2b_224(PLATFORM_OWNER_SALT ‖ customerId)`, used as a **VerificationKey** stake credential |
| Customer (v2, claimed) | Has a CIP-30 wallet | Their own stake key |
| Settings admin | The platform | Owns the ContractsLibrary Settings instance (§3.4), if Settings is used |

## 3. State model

### 3.1 Token

- **One platform policy** `cip_policy`, registered once in the CIP-113 registry.
  - `cip_policy = issuance_mint(Script(minting_logic_hash), params_policy)`, from the core.
- **Asset name = campaign tag** = `blake2b_224(utf8(campaignId))`, 28 bytes.
  - Points are therefore scoped to a campaign, and so to its merchant.
  - The campaign id is a uuid, not personal data.
- **Quantity = points.**

### 3.2 Position

- **One position per (customer, campaign)**, at the PLB:
  - Address: payment credential = PLB script, stake credential = the customer's owner credential.
  - Value: min-ADA + `cip_policy.<campaign tag>` × points.
  - Datum: inline `Constr0[]` (unit). The owner credential is the only state; v2 claim needs nothing more.
- **A position is never removed.** The third-party path pairs every spent PLB input with an output at the same address and datum, carrying at least the input's lovelace. So burning a whole position leaves a **token-less shell** at the same address, holding the same min-ADA.
- **A shell is frozen for good** (verified on the devnet). The core `third_party` script rejects every spend of a PLB input that no longer holds the policy: a top-up, a sweep with no mint, a smaller re-creation, even an unchanged one. The holder path needs the placeholder's signature, which nobody has.
  - Each full redemption therefore **strands the position's min-ADA**. This is a unit-economics cost.
  - After a full redemption, the customer's next earn in that campaign opens a **new position (T1)** at the same address.
  - Positions are minted with the **minimum** ADA the ledger accepts (about 1.2 ADA on the devnet's parameters), to keep the stranded amount small.

### 3.3 Registry node

Three **separate** logic scripts, each a Plutus V3 withdraw-0.
- **Why separate:** with one shared hash the script couldn't tell which role the core invoked it in without inspecting the core withdrawals, an easy place to open a hole.
- **Cost:** one stake registration and deposit per script.

| Field | Value |
|---|---|
| `minting_logic_script` | ours: `loyalty_points_mint` (must be a Script credential; a VerificationKey aborts registration) |
| `transfer_logic_script` | ours: `loyalty_points_transfer`, always rejects |
| `third_party_logic_script` | ours: `loyalty_points_third_party` |
| `unfracking_logic_script` | forbidden (empty vkey) |
| `global_state_cs` | empty |

- **`publish` handlers:** every script's `publish` accepts **only** stake-credential **registration**. This is the CIP-113 dummy module's handler. Deregistration and any other certificate fail (I7).

### 3.4 Issuer key location

- **Decided: a ContractsLibrary Settings UTxO holds the issuer key hash** (verified on the devnet).
  - `loyalty_points_mint` and `loyalty_points_third_party` read it as a **reference input**, following the repo's `protocol_settings.ak` and `settings.ts` pattern.
  - Settings is parameterised by `settings_policy` and `settings_token_name`. Its `current` is the single-field record `LoyaltySettings { issuer: VerificationKeyHash }`, the `Constr(0, [_])` shape the library's `settings_typed` validator requires.
  - **Rotation:** propose and then apply a new issuer key in Settings. The token and registry node stay unchanged. Verified: after rotation the new key mints and the old key fails.
  - **Cost:** about 54,000 lovelace extra per transaction compared with a signature-only native script.

### 3.5 Script parameters

| Script | Parameters |
|---|---|
| `loyalty_points_mint` | `plb_cred` (PLB script hash); `settings_policy`, `settings_token_name` |
| `loyalty_points_third_party` | `plb_cred`; `cip_policy`; `settings_policy`, `settings_token_name` |
| `loyalty_points_transfer` | none |

**`loyalty_points_mint` cannot take `cip_policy` as a parameter.** The policy id is derived from `minting_logic_hash`, so the dependency would be circular. Instead the script requires that the transaction mints **exactly one policy** with **exactly one asset name**, and treats that policy as `cip_policy`. The core's `issuance_logic` ties that policy to this script.

## 4. Transactions

All transactions are **issuer-signed** and **issuer-funded**, with **one action per transaction** in v1 (no batching).

Common pieces:
- **Reference inputs:** the core protocol-params UTxO, our registry node and the Settings UTxO.
- **Core issuance withdrawals:** `issuance_logic` takes a redeemer Map `{ cip_policy → RefInput{ node_idx } }`.
- **Mint redeemer:** `IssuanceMintRedeemer{ params_idx }`.

| # | Transaction | Inputs | Mint | Withdraw-0s | Outputs | Signed by |
|---|---|---|---|---|---|---|
| T0 | **Register** | issuer funds | — | — | Registry node insert for `cip_policy` (`RegistryInsert{ key, minting_logic_script }`); stake registrations for the three logic scripts; reference-script UTxOs | Issuer |
| T1 | **Earn (new position)** | issuer funds | +n `cip_policy.<tag>` | `loyalty_points_mint`; core `issuance_logic` | one PLB output: owner = customer credential, minimum ADA + n, datum `Constr0[]` | Issuer |
| T2 | **Earn (existing position)** | the position (PLB, `BaseSpendRedeemer{ params_idx, wdrl_idx }`) + issuer funds | +n | PLG `ThirdPartyAct`; core `third_party` (`ThirdPartyRedeemer{ registry_node_idx, outputs_start_idx }`); `loyalty_points_third_party`; `loyalty_points_mint`; core `issuance_logic` | paired output: same address and datum, lovelace ≥ input, quantity q + n | Issuer |
| T3 | **Redeem** | as T2 | −t (t = the campaign's reward threshold) | as T2 | paired output: same address and datum, lovelace ≥ input, quantity q − t (a frozen token-less shell if 0, §3.2) | Issuer |
| T4 | **Owner transfer** | — | — | — | **Always rejected** (§5 I3) | — |
| T5 | **Claim (v2)** | the placeholder position | — | as T2, without the mint ones | the paired output stays at the placeholder as a token-less shell; a destination output (before `outputs_start_idx`) at PLB + the **customer's own credential** carries the q points | Issuer **and** the new owner (required signer) |

Notes:
- **`wdrl_idx`** is PLG's index among **all** script withdrawals, native-script ones included, in ledger (bytewise) order. Getting it wrong fails the PLB.
- **Paired outputs** follow the ledger order of the spent PLB inputs, starting at `outputs_start_idx`. Destination outputs (T5 only) come before it.
- **Which earn shape applies:** T2 when the customer has a position in the campaign that still holds points; otherwise T1, which includes after a full redemption (§3.2).
- **Traceability:** each transaction carries CIP-20 metadata under **label 674**: `{"msg": ["jp:evt:<eventId>"]}`, with the backend event's uuid. **No personal data**: no names, contacts, purchase amounts or references.

### 4.1 Submission rules (backend, implemented at C2/C3)

- **At most one in-flight transaction per position.**
  - An earn or redeem on a position whose previous transaction is still `PENDING` stays `NOT_SUBMITTED`.
  - The confirmation job submits it once the previous one is `CONFIRMED`.
  - Chaining on unconfirmed outputs is not used in v1.
- **One sequential submission queue** (first in, first out) carries **every** chain transaction.
  - **Why:** all merchants share the platform's signing wallet, so concurrent earns at different shops would otherwise compete for the same fee UTxOs. That's a reliability issue, not a security one; the ledger already rejects double spends.
  - Verified: with one issuer UTxO, a second unconfirmed earn fails (`BadInputsUTxO`, plus no collateral). Even with funds split into ten UTxOs, two builds that select from the whole wallet pick the same change UTxO and conflict.
  - The queue also enforces the one-in-flight rule.
  - Its timings (poll interval, retry limits) live in `backend/src/common/constants.ts`.
- **After each submit, the builder must not reuse spent UTxOs.** Mesh's provider cache keeps address queries for about 10 s; clear it, or submit through the wallet, so the next build sees the new state.
- **v2 scaling:**
  - Parallel submission needs the backend to **assign each in-flight transaction its own fee and collateral UTxO**. Verified on the devnet: with one 10 ADA UTxO assigned per transaction, both went through.
  - Chaining a second earn on a position's unconfirmed output is accepted by the node (verified on the devnet), but is not used in v1.

## 5. Invariants

- **I1:** points are created only by an issuer-signed mint and destroyed only by an issuer-signed burn.
- **I2:** the third-party path never changes a position's owner. **v2 exception:** Claim (T5) moves points from a placeholder to a credential whose key **signs the transaction**.
- **I3:** owner-initiated (transfer-path) movements always fail. This holds for keyless owners (the core's ownership check) and for claimed owners (`loyalty_points_transfer` rejects).
- **I4:** the quantity of `cip_policy.<tag>` across the transaction's PLB inputs and outputs changes by **exactly** the minted amount (positive on earn, negative on redeem). No leakage, and positions never go negative.
- **I5:** one action per transaction. A third-party transaction spends exactly one position, so no output can satisfy two actions.
- **I6:** every output carrying `cip_policy` sits at the PLB, and every paired output keeps at least its input's lovelace. The first is also enforced by the core; it's re-checked here.
- **I7:** no path deregisters a logic script's stake credential: every `publish` handler accepts registration only.
- **I8:** a transaction touches exactly one asset name (campaign tag); the tag of a position never changes.

## 6. Validator rules (C1)

### `loyalty_points_mint` (withdraw-0)

- **Signature:** the issuer key from Settings (or the parameter) is in `extra_signatories`.
- **One policy, one name:** the transaction mints exactly one policy with exactly one asset name, and a non-zero quantity.
- **Positive mint without any spent PLB input of that policy (T1):**
  - all minted tokens are in **one** PLB output;
  - that output's stake credential is an inline VerificationKey credential;
  - its datum is `Constr0[]`.
- **Any other mint (T2, T3):** the transaction spends exactly one PLB input holding that policy. `loyalty_points_third_party` checks the rest.

### `loyalty_points_third_party` (withdraw-0)

- **Signature:** the issuer key is in `extra_signatories`.
- **One input:** exactly one spent PLB input holds `cip_policy` (I5). Its owner is O and its tag is the single asset name t (I8). Shells never reach this script: the core rejects them first (§3.2).
- **No owner change (I2):**
  - all PLB outputs carrying `cip_policy` are owned by O;
  - no output carrying `cip_policy` leaves the PLB (I6);
  - v1 allows no destination outputs.
- **Exact quantity change (I4):** Σ outputs(`cip_policy`.t) − Σ inputs(`cip_policy`.t) = the minted quantity of `cip_policy`.t.

### `loyalty_points_transfer` (withdraw-0)

- Always fails (I3).

### All three: `publish`

- Accepts only a registration certificate for its own credential (I7).

## 7. Tests (Aiken, `aiken check`)

Each allowed shape has a passing test. Each forbidden movement has a failing test.

**Pass:**
- T1 mint into a new placeholder position;
- T2 top-up;
- T3 partial redeem;
- T3 full redeem leaving a shell;
- T1 into a new position next to an existing shell;
- registration certificates for each script.

**Fail:**
- mint without the issuer's signature;
- third-party action without the issuer's signature;
- owner change on T2 or T3, with or without a destination output;
- quantity change not matched by mint or burn, in either direction;
- burn without the matching position decrease;
- tokens sent to a non-PLB address;
- two positions spent in one transaction;
- two asset names minted, or a different tag in the output;
- T1 output with a datum other than `Constr0[]`, or split across two outputs;
- any call to `loyalty_points_transfer`;
- a deregistration certificate for each script.

The devnet end-to-end test (C2, draft at `cardano/devnet/test/loyalty-points.e2e.test.ts`) runs:
- register;
- earn into a new position, then into an existing one;
- redeem;
- an owner transfer, which is rejected.

## 8. Off-chain interface (used by the backend's chain adapter)

Exported from the `cardano/off-chain` package:

```ts
ownerCredential(salt: string, customerId: string): string          // placeholder stake key hash (hex, 28 bytes)
campaignTag(campaignId: string): string                            // asset name (hex, 28 bytes)
buildEarnTx(action: { owner: string; campaignTag: string; points: number; eventId: string }): Promise<{ txCbor: string; txHash: string }>
buildRedeemTx(action: { owner: string; campaignTag: string; points: number; eventId: string }): Promise<{ txCbor: string; txHash: string }>
```

- **One action per call** (no batching in v1).
- `buildEarnTx` picks T1 or T2 from the chain state of the owner's position.
- Both builders sign with the issuer key and return the signed CBOR; the backend submits it through its `BlockchainProvider` and its submission queue (§4.1).

## 9. Deployment

1. **Deploy the CIP-113 core** (registry, PLB, PLG, delegates, protocol params, issuance) with ContractsLibrary's reference deployment (`offchain/meshjs/e2e/src/cip113/deploy.ts`). Do it on the **devnet** first, then **preprod**. No reusable preprod deployment exists.
2. **Launch the Settings instance** holding the issuer key hash.
3. **Register this module (T0):** stake-register the three logic scripts, insert the registry node, and publish the reference scripts.
4. **Record** the script hashes, `cip_policy`, the registry node and the Settings instance in the README.

### 9.1 Costs

Measured on the devnet (11 Dec 2026), with scripts attached inline; to be confirmed on preprod at C3.

| Item | Lovelace |
|---|---|
| CIP-113 core deployment | 35,307,562 (12,000,000 stake deposits, 21,000,000 locked in genesis UTxOs, about 2,300,000 fees). Reference-script UTxOs for the 10 core scripts would add about 78,200,000 (estimate) |
| Module registration | 3 stake registrations: 6,501,519 (6,000,000 deposits); registry node insert: 2,355,655 (2,000,000 locked in the node) |
| Fee, T1 (signature-only logic) | 350,046 |
| Fee, T1 reading Settings | 404,013 |
| Fee, T2 / T3 | 510,326 |
| Minimum ADA per position (stranded on full redemption) | 1,198,180 |

Fees will change once reference scripts replace inline scripts.

## 10. Open questions

- **v2 claim:** confirm the deployed core accepts a third-party action that moves points without changing the total amount. The CIP text and the implementation docs disagree on whether an amount must change.
- **v2:** per-merchant issuer keys, and a fee-UTxO pool for parallel submission.
