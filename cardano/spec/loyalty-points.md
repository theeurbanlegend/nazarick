# Loyalty points: CIP-113 module specification

Status: **skeleton**. The backend agent completes the sections marked TODO before writing validators (see `docs/api/AGENT_BUILDMAP.md` §3, chain work). Read the CIP-113 module guide and ContractsLibrary's Event-triggered assets spec (`docs/event-triggered-assets/spec.md` in `input-output-hk/contracts-library`) first; this module forks its structure.

## 1. Summary

Merchant loyalty points are a **CIP-113 programmable token** custodied at the Programmable Logic Base (PLB). Ownership is the UTxO's inline **stake credential**, as in CIP-113.

- **Earn** mints points to a customer's position.
- **Redeem** burns them.
- **Customer-initiated transfers are rejected:** points are non-transferable and merchant-specific.
- **v1 custody is keyless:** each customer's position is owned by a **placeholder credential** that nobody holds a key for, so every movement goes through the issuer path under this module's rules.
- **v2 adds claim:** a one-time move of a customer's position to their own credential.

## 2. Roles

| Role | Who | Key |
|---|---|---|
| Issuer | The JiraniPoints platform, acting on a merchant's instruction (the backend) | Platform issuer signing key from env. Per-merchant keys are a later version |
| Customer (v1) | Wallet-less; identified by email or phone off-chain | None. Placeholder credential `blake2b_224(PLATFORM_OWNER_SALT ‖ customerId)` |
| Customer (v2, claimed) | Has a CIP-30 wallet | Their own stake credential |

## 3. State model

### 3.1 Token
- One governed `cip_policy` for the platform, registered once in the CIP-113 registry.
- **Asset name = campaign tag**, so points are per campaign membership. TODO: define the tag, e.g. the first 28 bytes of `blake2b_256(campaignId)`.
- **Quantity = points.**

### 3.2 Position
- One UTxO at the PLB per (customer, campaign): stake credential = the customer's owner credential; value = min-ADA + `cip_policy.<campaign tag>` × points.
- TODO: decide whether the position carries a datum (e.g. for v2 claim state) or none.

### 3.3 Registry node stance
- `minting_logic`: **ours**. Register, Earn mint and Redeem burn, all issuer-signed.
- `transfer_logic`: **ours**. Rejects every owner-initiated transfer (non-transferable).
- `third_party_logic`: **ours**. The issuer path, allowing only the shapes in §4.
- `unfracking_logic`: forbidden.
- Global state: empty.
- TODO: confirm field names and the node layout against the CIP-113 core version deployed by ContractsLibrary's reference script.

## 4. Transactions

TODO: complete each row (inputs, reference inputs, mint, withdrawals, outputs, signatures, constraints) in the Event-triggered assets spec's table style.

| # | Transaction | Shape (summary) | Signed by |
|---|---|---|---|
| T0 | **Register** | Insert the RegistryNode for `cip_policy` pinning our logic scripts. No tokens minted | Issuer |
| T1 | **Earn** (first) | Mint `n` of `<campaign tag>` into a **new** position at the PLB, owned by the customer's credential | Issuer |
| T2 | **Earn** (existing position) | Third-party path: spend the position, mint `n`, re-create it with the **same owner**, quantity `q + n` | Issuer |
| T3 | **Redeem** | Third-party path: spend the position, burn `t` (the reward threshold), re-create it with the same owner and `q − t` (or none if `q − t = 0`) | Issuer |
| T4 | **Owner transfer** | Always **rejected** | — |
| T5 | **Claim** (v2) | Third-party path: spend the placeholder-owned position, re-create it with the **customer's own credential**, same quantity | Issuer, plus proof of the customer's consent (TODO: v2 design) |

**Batching:** several Earn or Redeem actions for different positions may share one transaction, as long as each is checked independently. No output may satisfy two actions (double satisfaction).

**Traceability:** each transaction carries the backend event IDs in its metadata (TODO: pick a metadata label). **No personal data on-chain.**

## 5. Invariants

- **I1:** points are created only by an issuer-signed mint, and destroyed only by an issuer-signed burn.
- **I2:** the third-party path never changes a position's owner, except Claim (v2), which moves it from a placeholder to a customer credential exactly once.
- **I3:** owner-initiated transfers always fail.
- **I4:** a Redeem burns exactly the quantity removed from the position (no leakage), and positions never go negative.
- **I5:** each action in a batched transaction is bound to its own input and output (no double satisfaction).
- **I6:** every position output keeps enough min-ADA, and its address stays at the PLB.

## 6. Tests (Aiken, `aiken check`)

TODO: one passing test per allowed shape (T0–T3) and **one failing test per forbidden movement**:
- owner transfer;
- mint without the issuer;
- owner change on Earn or Redeem;
- quantity mismatch;
- two actions sharing one output;
- burn without the matching position decrease.

## 7. Off-chain interface (used by the backend's chain adapter)

Exported from the `cardano/off-chain/` package (names to confirm in this spec before implementing):

```ts
ownerCredential(salt: string, customerId: string): string          // placeholder stake key hash (hex)
campaignTag(campaignId: string): string                            // asset name (hex)
buildEarnTx(actions: { owner: string; campaignTag: string; points: number; eventId: string }[]): Promise<{ txCbor: string; txHash: string }>
buildRedeemTx(action: { owner: string; campaignTag: string; points: number; eventId: string }): Promise<{ txCbor: string; txHash: string }>
```

- Both builders sign with the issuer key and return the signed CBOR; the backend submits it through its `BlockchainProvider`.

## 8. Deployment

1. Deploy the CIP-113 core (registry, PLB, protocol params) using ContractsLibrary's MeshJS `cip113/` helpers and its reference deploy script, on the **devnet** first, then **preprod**.
2. Register this module (T0).
3. Record script hashes, the `cip_policy` ID and the registry details in the README.

## 9. Open questions

- TODO: per-merchant issuer keys (v2) versus one platform issuer key (v1).
- TODO: v2 claim consent proof (signed message from the customer's wallet, verified off-chain or on-chain?).
