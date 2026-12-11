# JiraniPoints build map: backend ⇄ frontend

How two people on separate branches reach Sunday's deadline with almost no integration work.

**The idea:** agree the API contract first (`docs/api/openapi.yaml`) and put it on `main`. Then:
- the frontend builds against a **mock server generated from that contract**;
- the backend builds **to** that contract, and tests check its responses against it;
- at each checkpoint the frontend flips one environment variable from the mock to the real backend.

If both sides follow the contract, switching should just work.

| | |
|---|---|
| Contract | `docs/api/openapi.yaml` (OpenAPI 3.1, 24 operations, validated) |
| Mock server | Prism, generated from the contract, no code |
| Frontend types | Generated from the contract with `openapi-typescript` |
| Deadline | **Sun 13 Dec 18:00 UTC = 21:00 EAT** (feature freeze 18:00 EAT) |

---

## 1. Ground rules

1. **The contract lives on `main`.** Both feature branches start from the commit that adds it.
2. **Nobody changes the API shape on their own branch.** A change goes in a tiny `contract/<name>` PR to `main`, gets merged, and then both branches rebase. Agree in chat first; takes 5 minutes.
3. **Additive changes are cheap; breaking ones are expensive.** Prefer adding an optional field over renaming or removing one.
4. **The frontend never invents fields.** If a screen needs data the contract doesn't have, that's a contract PR, not a workaround.
5. **The backend never returns extra shapes silently.** Response validation in tests catches drift (§7).
6. **Same names everywhere:** `operationId`s in the contract are the function names in the frontend API client and the handler names in the backend.

---

## 2. One-time setup (both of you, ~45 min, before splitting)

Do this on `main` together, then branch.

```bash
# 1. The contract is already in the repo at docs/api/openapi.yaml; commit it to main
git add docs && git commit -m "docs: PRD, API contract, build map"

# 2. Frontend types (re-run whenever the contract changes)
npx openapi-typescript docs/api/openapi.yaml -o frontend/src/api/schema.d.ts

# 3. Mock server (frontend dev runs against this until each checkpoint)
npx @stoplight/prism-cli mock docs/api/openapi.yaml -p 4010
```

Suggested additions to the root `Justfile` (one command each, easy to remember):

```make
api-mock:
    npx @stoplight/prism-cli mock docs/api/openapi.yaml -p 4010
api-types:
    npx openapi-typescript docs/api/openapi.yaml -o frontend/src/api/schema.d.ts
```

**Frontend client:** axios, typed with the generated contract types, so a contract change shows up as a TypeScript error rather than a runtime surprise.

```ts
// frontend/src/api/client.ts
import axios from "axios";
export const http = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL });

// frontend/src/api/endpoints.ts — one typed function per operationId
import type { components } from "./schema";
type S = components["schemas"];
export const createCampaign = (body: S["CampaignInput"]) =>
  http.post<S["Campaign"]>("/campaigns", body).then((r) => r.data);
```

**Backend:** NestJS + TypeORM + PostgreSQL, following `docs/api/CONVENTIONS.md`.

| `VITE_API_BASE_URL` | Talks to |
|---|---|
| `http://127.0.0.1:4010` | Prism mock |
| `http://localhost:3000/api/v1` | Real backend |

**Branches:** `main` (contract and shared config) → `feat/backend`, `feat/frontend`, and `contract/*` for contract changes.

---

## 3. Conventions both sides rely on

| Topic | Rule |
|---|---|
| Base path | `/api/v1` |
| Format | JSON, camelCase, string IDs (uuids from the database), ISO 8601 UTC timestamps |
| Points / money | Integers. Money is whole KSh in fields ending `Kes` |
| Merchant auth | `Authorization: Bearer <JWT>` from register/login. Restore a session with `GET /auth/me` |
| Customer auth | `X-Customer-Token: <token>` returned by the join endpoint. Frontend keeps it in `localStorage` |
| Errors | Always `{ "error": { "code", "message", "details?" } }`. The UI switches on `code`, shows `message` |
| Idempotency | `Idempotency-Key: <uuid>` **required** on join, earn and redeem. One UUID per user action, reused on retry. Same key + same body → original response (200). Same key + different body → 409 `IDEMPOTENCY_CONFLICT` |
| Pagination | `?cursor=&limit=` → `{ items, nextCursor }`; `nextCursor: null` means the end |
| Balances (decision b) | **Only confirmed points can be spent.** `spendable` = confirmed earned − redeemed; `pending` = earned but not yet confirmed (queued or confirming); `total` = spendable + pending. The Redeem button is enabled when `total` covers the threshold; the UI shows `pending` as "on the way" |
| Checkpoints | The ledger is off-chain and **checkpointed** to Cardano: one transaction per window (`CHECKPOINT_WINDOW_MINUTES`, default 60; 2 for the demo) carrying the roots of all balances and events. Empty windows are skipped. Earns and redemptions are both recorded in the next checkpoint; all events in a checkpoint share its `txHash`. A redemption that needs pending points can trigger an **express** checkpoint, capped per shop per month |
| Chain status | `chainTx.status`: `NOT_SUBMITTED` (queued for the next checkpoint, or awaiting a retry; no `txHash`) → `PENDING` (checkpoint submitted, `txHash` set) → `CONFIRMED` (points become spendable) or `FAILED` (earned points not credited). Never show FAILED, PENDING or NOT_SUBMITTED as confirmed |
| Polling | Don't poll after an earn or a redeem: either can wait up to a checkpoint window. Show "Queued for Cardano" and refresh when the screen is reopened. The reward is handed over as soon as redeem returns 201 |
| Redeem with pending points | 409 `POINTS_CONFIRMING`. If `details.retryAfterSeconds` ≤ 180, an express checkpoint is on its way: show "Recording on Cardano… about a minute", poll the membership every 5 s until `balance.spendable >= rewardThreshold`, then call redeem again with a **new** `Idempotency-Key`. If it's longer (the shop's express allowance is used up), show "These points confirm at the next checkpoint, in about N minutes" and don't auto-retry |
| Verify on Cardano | `GET /customer/me/memberships/{membershipId}/proof` returns the latest confirmed checkpoint containing the balance, the proof and `verified`. Offer the JSON as a downloadable receipt |
| Points calculation | Server only. Earn requests carry **no points field** (`additionalProperties: false`) |

---

## 4. Endpoint map

**Priority:** **P0** is needed for the demo checklist; **P1** is the dashboard and history; **P2** is nice to have.
**CP:** the checkpoint (§6) by which the backend has it working for real.

| # | Operation (`operationId`) | Method and path | Auth | Idem. | Stories / FR | Pri | CP |
|---|---|---|---|---|---|---|---|
| 1 | `getHealth` | GET `/health` | none | | status banner | P1 | CP1 |
| 2 | `registerMerchant` | POST `/auth/register` | none | | MUS-1.1, 1.2 · FR-01/02 | P0 | CP1 |
| 3 | `login` | POST `/auth/login` | none | | MUS-1.1 · FR-01 | P0 | CP1 |
| 4 | `getMe` | GET `/auth/me` | merchant | | session restore | P0 | CP1 |
| 5 | `getBusinessProfile` | GET `/business/profile` | merchant | | MUS-1.2 · FR-02 | P1 | CP1 |
| 6 | `updateBusinessProfile` | PUT `/business/profile` | merchant | | MUS-1.2 · FR-02 | P1 | CP1 |
| 7 | `listCampaigns` | GET `/campaigns` | merchant | | MUS-1.3 · FR-03 | P0 | CP1 |
| 8 | `createCampaign` | POST `/campaigns` | merchant | | MUS-1.3, 1.4 · FR-03 | P0 | CP1 |
| 9 | `getCampaign` | GET `/campaigns/{campaignId}` | merchant | | MUS-1.3, 1.4 | P0 | CP1 |
| 10 | `updateCampaign` | PATCH `/campaigns/{campaignId}` | merchant | | MUS-1.3 (pause) · FR-03 | P0 | CP1 |
| 11 | `getPublicCampaign` | GET `/public/campaigns/{joinCode}` | none | | CUS-1.1 (join page) | P0 | CP1 |
| 12 | `joinCampaign` | POST `/public/campaigns/{joinCode}/join` | none | ✓ | CUS-1.1 · FR-04/05 | P0 | CP1 |
| 13 | `getCustomerLoyalty` | GET `/customer/me` | customer | | CUS-1.2 · FR-08 | P0 | CP1 |
| 13b | `getBalanceProof` | GET `/customer/me/memberships/{membershipId}/proof` | customer | | CUS-1.3 (Verify on Cardano) | P0 | CP3 (fake proof from CP2) |
| 14 | `lookupCustomer` | GET `/customers/lookup?code=` | merchant | | SUS-1.1 · FR-05 | P0 | CP2 |
| 15 | `earnPoints` | POST `/loyalty/earn` | merchant | ✓ | SUS-1.2 · FR-06/10/12 | P0 | CP2 |
| 16 | `redeemReward` | POST `/loyalty/redeem` | merchant | ✓ | SUS-1.3 · FR-07/10/12 | P0 | CP2 |
| 17 | `getEvent` | GET `/loyalty/events/{eventId}` | merchant or customer | | MUS-1.6 · FR-11 | P0 | CP2 |
| 18 | `listEvents` | GET `/loyalty/events` | merchant | | MUS-1.5 · FR-09/12 | P1 | CP2 |
| 19 | `getMerchantOverview` | GET `/merchant/overview` | merchant | | MUS-1.5 · FR-09 | P0 | CP2 |
| 20 | `listMerchantCustomers` | GET `/merchant/customers` | merchant | | MUS-1.5 · FR-09 | P1 | CP2 |
| 21 | `seedDemoData` | POST `/dev/seed` | none (dev only) | | demo prep | P1 | CP2 |
| 22 | `listMerchants` | GET `/admin/merchants` | admin | | AUS-1.1 | P2 | CP3 |
| 23 | `updateMerchantStatus` | PATCH `/admin/merchants/{merchantId}` | admin | | AUS-1.1 | P2 | CP3 |
| 24 | `listChainFailures` | GET `/admin/chain-failures` | admin | | AUS-1.2 | P2 | CP3 |

**Changes from the PRD's original API table (deliberate):**
- Added `GET /public/campaigns/{joinCode}`: the join page needs to show the business and reward *before* the customer joins.
- `POST /campaigns/:id/join` became `POST /public/campaigns/{joinCode}/join`: customers know the short code from the QR, not the internal ID.
- `GET /customers/:customerId/loyalty` became `GET /customer/me` with `X-Customer-Token`: a guessable ID in the URL would expose other customers' data.
- Added `GET /customers/lookup?code=`: staff scan a QR and need the membership ID for earn and redeem.
- Added `GET /auth/me`, `GET /merchant/customers`, `GET /loyalty/events` (list), `GET /health`, `/admin/*` and `/dev/seed`.
- Added `GET /customer/me/memberships/{membershipId}/proof` (11 Dec, checkpoint model): "Verify on Cardano" and the downloadable proof receipt.

---

## 5. Frontend screens → endpoints

| Route | Screen | Calls | Notes |
|---|---|---|---|
| `/login`, `/register` | Merchant auth | 2, 3 | Store the JWT; then go to `/dashboard` |
| (app load) | Session restore | 4 | 401 → `/login` |
| `/dashboard` | Merchant overview | 19, (18) | Metrics cards plus recent activity with chain badges |
| `/campaigns` | Campaign list | 7 | |
| `/campaigns/new` | Create campaign | 8 | Then show the QR from `joinUrl` |
| `/campaigns/:id` | Campaign detail, QR, pause | 9, 10, 20 | QR encodes `joinUrl`; pause = PATCH `{status:"PAUSED"}` |
| `/profile` | Business profile | 5, 6 | |
| `/counter` | **Staff counter** (scan → earn/redeem) | 14 → 15 / 16 | The demo's key screen. New `Idempotency-Key` per button press; reuse it on retry |
| `/activity` | Event history | 18 | Chain status and explorer link per row |
| `/join/:joinCode` | Customer join | 11 → 12 | Save `customerToken`; then go to `/me` |
| `/me` | Customer card (QR, points, progress) | 13, (17) | QR renders `customer.qrPayload` |
| `/me/verify/:membershipId` | Verify on Cardano | 13b | Checkpoint epoch and explorer link, `verified` badge, download receipt |
| `/admin` | Admin | 22–24 | P2 |

**Error code → UI behaviour (frontend):**

| `code` | UI |
|---|---|
| `VALIDATION_FAILED` | Inline field error (`details.field`) |
| `UNAUTHENTICATED` | Clear the token and go to `/login` (merchant) or `/join` help (customer) |
| `FORBIDDEN`, `MERCHANT_SUSPENDED` | Full-page message |
| `NOT_FOUND` | "Not found" state (e.g. bad join code, unknown customer code) |
| `CAMPAIGN_PAUSED` | Banner: "This campaign is paused" |
| `INSUFFICIENT_POINTS` | Show `details.spendable` / `details.required` |
| `POINTS_CONFIRMING` | Not an error to the user: see "Redeem with pending points" in §3 |
| `IDEMPOTENCY_CONFLICT` | Should never appear in normal use; generate a fresh key and ask the user to retry |
| `RATE_LIMITED`, `INTERNAL` | Toast and retry button |

---

## 6. Integration checkpoints

At each checkpoint the frontend points `VITE_API_BASE_URL` at the real backend and runs the smoke test (§8) for the endpoints listed. **Fix forward; don't wait for the next checkpoint.**

The build days are Fri 11, Sat 12 and Sun 13 Dec; submission is **Sun 13 Dec 18:00 UTC (21:00 EAT)**.

| CP | When (EAT) | When (UTC) | Backend has real | Frontend has (on the mock first) |
|---|---|---|---|---|
| **CP0** | Fri 11 Dec 10:00 | 07:00 | Contract merged to `main`, both branches created, mock running | Routing, layout, API client, auth pages |
| **CP1** | Fri 11 Dec 18:00 | 15:00 | #1–13: auth, profile, campaigns, public join, customer view | Campaign screens, QR, join page, customer card |
| **CP2** | Sat 12 Dec 13:00 | 10:00 | #14–21 with the **fake chain anchor** (§7): lookup, earn, redeem, events, overview, seed | Counter screen with polling, dashboard, activity |
| **CP3** | Sat 12 Dec 22:00 | 19:00 | Real chain anchoring on **preprod**; validator deployed; #22–24 if time | Chain badges and explorer links; error states polished |
| **CP4: freeze** | Sun 13 Dec 18:00 | 15:00 | Bug fixes only after this | Bug fixes only after this |
| **Submit** | Sun 13 Dec 21:00 | 18:00 | README: addresses, policy IDs, team, `just frontend` | Pitch PDF in the final commit |

## 7. Backend notes that keep the frontend unblocked

**Chain anchoring sits behind one interface.** Build the fake first, so the full status lifecycle exists from CP2 even before real Cardano work lands:

```ts
// Builds and signs the checkpoint transaction (uses the repo's off-chain package)
interface ChainAnchor {
  buildCheckpointTx(header: CheckpointHeader): Promise<{ txCbor: string; txHash: string }>;
}

// Talks to "a blockchain", never to a named vendor. Demeter is one adapter; others can be swapped in by config.
interface BlockchainProvider {
  submitTx(txCbor: string): Promise<{ txHash: string }>;
  getTxStatus(txHash: string): Promise<{ found: boolean; confirmations: number }>;
}

// CheckpointHeader = { epoch, prevHeaderHash, stateRoot, eventsRoot }  (roots only; no personal data)
// Fake adapters: FakeChainAnchor + FakeBlockchainProvider (found after ~10 s; FAKE_CHAIN_FAIL_RATE makes some fail)
// Real adapters (CP3): CardanoChainAnchor + DemeterBlockchainProvider (Blockfrost-compatible API on preprod)
```

**Ledger and checkpoints in the backend (decision b):**
- **Earn:** write the event in **one database transaction**, respond **201** with `chainTx.status = NOT_SUBMITTED` and no `txHash`. The event waits for the next checkpoint.
- **Redeem:**
  - `spendable >= threshold`: deduct in one database transaction, respond 201 (`NOT_SUBMITTED`); the redemption is recorded in the next checkpoint and never reversed;
  - `spendable < threshold <= total`: deduct nothing, respond 409 `POINTS_CONFIRMING`. If the business has express checkpoints left this month (`EXPRESS_CHECKPOINTS_PER_MONTH`), commit one now (`retryAfterSeconds` ≈ 60); otherwise `retryAfterSeconds` = time to the next scheduled checkpoint;
  - otherwise 409 `INSUFFICIENT_POINTS`.
- **Checkpoint builder** (replaces any batcher):
  - every `CHECKPOINT_WINDOW_MINUTES`, if any event is waiting (empty windows are skipped), or on an express request;
  - assigns the waiting events to a new `Checkpoint` (epoch = last + 1), rebuilds the state tree (per-shop subtrees under one root; leaf key from the membership ID, value = balance including this checkpoint's events) and the events tree, and calls `buildCheckpointTx`;
  - **only one checkpoint in flight**: the next one waits until the previous one is `CONFIRMED` (each spends the previous state UTxO). All submissions go through the single first-in, first-out submission queue;
  - keeps what's needed to serve proofs for the latest confirmed checkpoint (rebuild the trees deterministically from the events with `checkpoint.epoch <= N`, or store a snapshot).
- **Background job** (`@nestjs/schedule`, every few seconds):
  - asks `BlockchainProvider.getTxStatus` about the `PENDING` checkpoint;
  - once `confirmations >= CONFIRMATION_DEPTH`, marks the checkpoint and all its events `CONFIRMED` (earned points move from pending to spendable);
  - if the checkpoint is rejected or times out, rebuilds it with the same epoch and resubmits; events are never confirmed without a confirmed checkpoint;
  - depth, interval, limits and the defaults for `CHECKPOINT_WINDOW_MINUTES` (60) and `EXPRESS_CHECKPOINTS_PER_MONTH` live in `common/constants.ts`; the env overrides them.
- **Proofs:** `getBalanceProof` serves the membership's leaf and proof from the latest **confirmed** checkpoint, and checks it against the root read from the on-chain datum (`verified`).
- Store `(idempotencyKey, request hash, response)` so replays return the original response.
- **Never** put personal data on-chain: checkpoints carry only roots, and tree keys derive from internal IDs.
- `CHAIN_ANCHOR=fake|cardano` and `BLOCKCHAIN_PROVIDER=fake|demeter` env switches, so the demo can fall back to fake if preprod misbehaves on the day.

**Contract tests:** validate every response in the backend's test suite against `docs/api/openapi.yaml` (e.g. an OpenAPI response-validator middleware enabled in tests and dev). A drift then fails the backend's own tests instead of breaking the frontend at a checkpoint.

**Definition of done for an endpoint:**
- matches the contract (response validated);
- every documented error code is reachable and tested;
- idempotent where marked;
- covered by the smoke test.

---

## 8. Smoke test (run at each checkpoint, mock or real)

The demo flow as API calls. If this passes against the real backend, the demo works.

The script is `docs/api/smoke.sh` (next to this file). Run it with a test password and the base URL:

```bash
PW=testpass123 bash docs/api/smoke.sh                               # real backend (default http://localhost:3000/api/v1)
PW=testpass123 WAIT_CONFIRM=0 B=http://127.0.0.1:4010 bash docs/api/smoke.sh   # Prism mock
```

It registers a merchant, creates a campaign with a threshold of 2, joins as a customer, looks the customer up, and earns twice (both queued). It then redeems straight away and expects `POINTS_CONFIRMING`, which triggers an express checkpoint; **waits until `spendable` covers the reward** (up to ~2 minutes); redeems again with a new key; tries a third redeem (expects `INSUFFICIENT_POINTS`); fetches the customer's balance proof (expects `verified: true`); and prints the chain status, the customer's progress and the dashboard metrics. This exercises checkpoints, the express lane and proofs without waiting for the checkpoint window.

Against the mock (`B=http://127.0.0.1:4010`) every response is a static example and the mock keeps no state, so the second redeem succeeds there and prints `null` instead of `INSUFFICIENT_POINTS`. The run is still useful: it proves every request matches the contract. To see error responses on the mock, add the header `Prefer: code=409` (or 400, 401, 404).

---

## 9. Tracks and branches

Two-person team: who picks up which track is agreed over messaging as you go.

| Track | Branch |
|---|---|
| Contract (`docs/api/openapi.yaml`) | `main`, via `contract/*` PRs |
| Backend API, database, idempotency, chain adapters **and the checkpoint validator** (`cardano/on-chain/`, `cardano/off-chain/`, `cardano/spec/ledger-checkpoints.md`; milestones K0–K3 in AGENT_BUILDMAP §3) | `feat/backend` |
| Frontend app, API abstraction, QR scan/render | `feat/frontend` |
| Demo data, README, pitch | `main` |

**Open decisions that affect this map** (from the PRD):
- ~~Ledger (a) or (b)~~ **Decided: (b)**, earned points spendable only after chain confirmation. No contract shape change; the field descriptions in `openapi.yaml` were updated.
- ~~One transaction per action~~ **Decided 11 Dec: checkpoints.** The ledger is off-chain and checkpointed hourly (2 minutes in the demo); earns and redemptions both wait for the next checkpoint; express checkpoints are capped per shop. Contract changes: earn and redeem return `NOT_SUBMITTED` (queued), redeem can return 409 `POINTS_CONFIRMING`, and `getBalanceProof` was added.
- ~~Customer identifier~~ **Decided: email or phone, required at join** (the contract now requires `contact`). The demo uses pre-seeded data from `POST /dev/seed`; `customerCode` stays as the QR and counter lookup code.
- ~~One or many campaigns~~ **Decided: multiple per business, no tier limits enforced** in the proof of concept.
- ~~Chain model~~ **Decided 11 Dec (revised 20:13): off-chain ledger checkpointed to Cardano**, replacing per-customer CIP-113 positions after devnet measurements (PRD, "Chain cost and the checkpoint model"). On-chain: a thread token plus a checkpoint validator; issuer key from ContractsLibrary Settings.
- ~~Custody~~ **Decided: the platform operates the ledger in v1; balances are verifiable against public checkpoints, with proof receipts.** Self-custody claim (CIP-113) and merchant-led recovery are v2.

