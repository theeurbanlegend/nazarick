# Agent build map: JiraniPoints

Instructions for coding agents building the JiraniPoints MVP. You are one of two agents working in parallel on separate branches:

- **BACKEND agent:** branch `feat/backend`, directory `backend/`
- **FRONTEND agent:** branch `feat/frontend`, directory `frontend/`

Your task prompt tells you which one you are. If it doesn't, **stop and ask**.

The timeline is fixed: feature freeze **Sun 13 Dec 18:00 EAT (15:00 UTC)**. Finishing the P0 items completely beats starting everything.

---

## 0. Read these first, in this order

1. `AGENTS.md` (repo root): cardano-init project conventions. Follow it.
2. `docs/api/openapi.yaml`: **the API contract. The single source of truth for every request and response.**
3. `docs/api/BUILDMAP.md`: the human build map. You need:
   - §3 conventions;
   - §4 endpoint map (priorities P0/P1/P2 and checkpoints);
   - §5 screens → endpoints and error code → UI behaviour;
   - §7 backend notes (chain anchor, idempotency, contract tests).
4. `docs/JiraniPoints_PRD.md`: user stories (MUS/SUS/CUS/AUS), the end-to-end acceptance checklist, data model, security considerations.
5. `docs/api/CONVENTIONS.md`, the conventions cookbook.
   - **BACKEND agent:** §1–8 (NestJS, TypeORM, Postgres). Above all §2, *every fixed value comes from `src/common/constants.ts`*, and §4, *every external dependency sits behind a capability interface such as `BlockchainProvider`, never a vendor name*.
   - **FRONTEND agent:** §9, *atomic components and the API behind an `Api` interface*.

### 0.1 Ask the human: install Cardano Dev Skills

`AGENTS.md` (section "Cardano knowledge: use cardano-dev-skills") already says to use the skills, gives the install commands, and lists the relevant skills. Follow it. This section only adds **when to stop and ask the human**, because you can't install a plugin yourself.

**When:**
- **BACKEND agent:** before your first Cardano-specific work (chain adapters, the checkpoint validator, anything in `common/clients/chain/`), at the latest at the start of CP2.
- **FRONTEND agent:** only if your task includes wallet integration (CIP-30).

**What:** check whether the skills are available (e.g. `write-validator`, `design-token`, `build-transaction`, `query-chain`, `connect-wallet` in your skill list, or `.agents/skills` linked). If not, stop and post this to the human, word for word:

> Walk me through installing Cardano Dev Skills:
> https://github.com/cardano-foundation/cardano-dev-skills

Then talk them through the install steps from `AGENTS.md` (Claude Code), or from the skills repo's README for other hosts. For Codex, the `.agents/` link is already git-ignored; never commit it.

**Also relevant here:** `write-validator`, `review-contract` and `setup-devnet` for the checkpoint validator.

**`/cardano-context`:** `AGENTS.md` suggests running it once. It writes to `CLAUDE.md` and `AGENTS.md`, which both branches share. So **don't run it on your feature branch**; ask the human to run it once on `main`, if at all. `AGENTS.md` already carries the directive.

---

## 1. Hard rules (both agents)

1. **Never edit `docs/api/openapi.yaml`.** If the contract seems wrong or missing something, stop and report it with a proposed change. A human merges contract changes to `main`; you then rebase.
2. **Stay in your directories.**
   - **Backend:** `backend/`, plus the cardano-init components for the chain work (§3, Chain work): `cardano/on-chain/`, `cardano/off-chain/`, `cardano/devnet/` and `cardano/spec/`. Follow the golden rules in `AGENTS.md` there (blueprint and `.env` seams, each component standalone).
   - **Frontend:** `frontend/` only.
   - Nobody edits `docs/`, `cardano/blueprint/` (a build artifact) or the root `Justfile`. If you need a change there, report it.
3. **Don't change the cardano-init structure.** The project's build, test and devnet tooling depend on it.
4. **Never commit secrets.** Real env files (`.env`, `*/.env.local`) are git-ignored; keep it that way. Commit only `.env.example` files with empty values. Never put keys, seed phrases or passwords in code, tests or docs.
5. **Match the contract exactly:** names, casing, required fields, nullability, error codes. Don't add response fields the contract doesn't define; don't send request fields it doesn't accept.
6. **Commit small and often** on your branch, with clear messages. Don't rewrite shared history. Don't merge into `main` yourself.
7. **Tests must pass before you claim a checkpoint** (see §5).
8. **No unnecessary comments.** Code should explain itself through clear names and small functions.
   - Comment only non-obvious, custom logic: a business rule (e.g. why redemption ignores pending points), chain specifics, a workaround and its reason. Say **why**, not what.
   - No comments that restate the code, no commented-out code, no banner or section comments, no change logs or "added by" notes. Short JSDoc is fine on interfaces other code implements (e.g. `BlockchainProvider`).
9. **Build it as a normal product MVP** for real merchants and customers.
   - The planning docs mention a hackathon, judging, a pitch and demos. That's context for the humans only.
   - **Never** put hackathon, judge, pitch, demo, prototype or "proof of concept" wording in UI copy, page titles, app metadata (HTML title, manifest), code, comments, commit messages, error messages or seed data.
   - Seed data uses realistic Kenyan business and customer names, not "Demo Merchant" or "Test User". The `seedDemoData` operation name comes from the contract and stays as it is.

---

## 2. Defaults (unless your task prompt overrides them)

| Area | Default |
|---|---|
| Language | TypeScript everywhere, Node 22 |
| Backend | **NestJS**, structured per `docs/api/CONVENTIONS.md`; contract checked in e2e tests (each response validated against `docs/api/openapi.yaml`, e.g. with `jest-openapi`) |
| Database | **PostgreSQL via TypeORM (`pg`)**, migrations only (`synchronize: false`). Local Postgres from `backend/docker-compose.dev.yml`. Every balance change and its event in **one transaction** |
| Package manager | yarn via corepack (per CONVENTIONS) |
| Frontend | **React + Vite + TypeScript**, mobile-first. HTTP with **axios**; request and response types imported from `src/api/schema.d.ts`, generated by `openapi-typescript` |
| MeshJS in Vite | `vite-plugin-wasm`, `vite-plugin-top-level-await`, `vite-plugin-node-polyfills`, `build.target: "esnext"` (only if the frontend imports MeshJS at all; v1 probably doesn't need to) |
| QR | Any small, maintained React QR render and scan libraries |
| Ports | Backend `http://localhost:3000/api/v1`; frontend `http://localhost:5173`; mock `http://127.0.0.1:4010` |

---

## 3. BACKEND agent

**Goal:** a backend that implements `docs/api/openapi.yaml` exactly, so the frontend can switch from the mock to it with no code changes.

### Layout

```
backend/                      # NestJS app; layout per docs/api/CONVENTIONS.md §1
  Justfile                    # recipes: dev, build, test, db-up (docker compose), migrate, seed
  docker-compose.dev.yml      # local Postgres
  package.json
  .env.example                # PORT, DATABASE_URL, JWT_SECRET, CHAIN_ANCHOR=fake, BLOCKCHAIN_PROVIDER=fake, DEMETER_*, FRONTEND_BASE_URL (empty or safe defaults)
  src/
    common/constants.ts       # error codes, header names, ID/role names, pagination, polling and chain timings
    common/clients/chain/     # ChainAnchor + BlockchainProvider interfaces; fake, Cardano and Demeter adapters (BUILDMAP §7)
    modules/                  # auth, business, campaigns, public, customer, loyalty, merchant, admin, dev, health
    database/                 # entities, repositories, migrations, seed
  test/                       # e2e tests, including contract checks
```

Controller method names match the contract's `operationId`s (e.g. `CampaignsController.createCampaign`). Global prefix `api` plus URI version `1` gives the contract's `/api/v1` base path.

### Tasks by checkpoint

**CP1: Fri 11 Dec 18:00 EAT**
- [ ] NestJS project setup per CONVENTIONS, local Postgres, entities for the PRD "Data model", first migrations, `.env.example`, `common/constants.ts`.
- [ ] e2e contract checks: every response validated against `docs/api/openapi.yaml`.
- [ ] Global exception filter that always returns the `Error` shape, with codes taken from `ERROR_CODES` in `constants.ts`.
- [ ] `getHealth`, `registerMerchant`, `login`, `getMe`, `getBusinessProfile`, `updateBusinessProfile`.
- [ ] `listCampaigns`, `createCampaign`, `getCampaign`, `updateCampaign`:
  - `joinCode` is unique and short;
  - `joinUrl` = `${FRONTEND_BASE_URL}/join/${joinCode}`;
  - `CAMPAIGN_LOCKED` when changing rules on a campaign with members.
- [ ] `getPublicCampaign`, `joinCampaign`:
  - idempotent;
  - returns the existing membership (200) for the same contact;
  - `contact` (email or phone) is **required** and identifies the customer; normalise it (lower-case emails, E.164 phones) and reuse the existing customer for a known contact;
  - issues `customerToken` and a unique `customerCode`;
  - `CAMPAIGN_PAUSED` when the campaign is paused.
- [ ] `getCustomerLoyalty` with `X-Customer-Token`.

**CP2: Sat 12 Dec 13:00 EAT**
- [ ] `lookupCustomer`: only this merchant's memberships.
- [ ] `earnPoints` (decision **b**):
  - points computed **only** on the server from `earningRule` (PER_VISIT: `value`; PER_AMOUNT: `floor(purchaseAmountKes / value)`);
  - record the event in one DB transaction; the points count as **pending**, not spendable;
  - it waits for the next checkpoint; respond 201 with `chainTx.status` `NOT_SUBMITTED` and `txHash` null.
- [ ] `redeemReward`:
  - `spendable >= rewardThreshold`: deduct exactly `rewardThreshold`, immediately and inside one DB transaction; create a `Redemption` record; respond 201 (`NOT_SUBMITTED`). The redemption is recorded in the next checkpoint and never reversed;
  - `spendable < rewardThreshold <= total`: deduct nothing; respond 409 `POINTS_CONFIRMING` with `details` `{ spendable, pending, required, retryAfterSeconds }`. If the business has express checkpoints left this month (`EXPRESS_CHECKPOINTS_PER_MONTH`), commit one now and set `retryAfterSeconds` ≈ 60; otherwise set it to the time until the next scheduled checkpoint;
  - otherwise 409 `INSUFFICIENT_POINTS` with `details` `{ spendable, pending, required }`.
- [ ] **Checkpoint builder** (BUILDMAP §7):
  - runs every `CHECKPOINT_WINDOW_MINUTES` when any event is waiting (empty windows skipped), or on an express request;
  - assigns waiting events to a new `Checkpoint` entity (epoch = last + 1, `prevHeaderHash`, `stateRoot`, `eventsRoot`, `express`), and calls `ChainAnchor.buildCheckpointTx(header)`;
  - **state tree:** per-shop subtrees under one root, built with `@aiken-lang/merkle-patricia-forestry`; leaf key from the membership ID (never personal data), value = balance including this checkpoint's events. **Events tree:** the event IDs and deltas in this checkpoint. Build the trees with the real library from CP2; only the chain is faked;
  - **one checkpoint in flight at a time** (each spends the previous state UTxO); every submission goes through the single first-in, first-out queue;
  - add `CHECKPOINT_WINDOW_MINUTES` and `EXPRESS_CHECKPOINTS_PER_MONTH` to `.env.example`; defaults in `constants.ts` (60 and 10);
  - tests: window with events, empty window skipped, express trigger, express allowance exhausted, one-in-flight, a rejected checkpoint rebuilt with the same epoch, deterministic roots for the same events.
- [ ] `getBalanceProof`: the membership's leaf and proof from the latest **confirmed** checkpoint, `verified` = the proof checked against that checkpoint's root (from the chain via the adapter; the fake adapter returns the stored root). 404 if the membership isn't in any confirmed checkpoint yet.
- [ ] Idempotency for join, earn and redeem: store `(key, request hash, response)`. Same key + same body → original response with 200. Same key + different body → 409 `IDEMPOTENCY_CONFLICT`. Missing key → 400 `VALIDATION_FAILED`.
- [ ] `ChainAnchor` (`buildCheckpointTx`) and **`BlockchainProvider`** interfaces (BUILDMAP §7) in `common/clients/chain/`, with **fake adapters**: a random 64-hex hash, the tx is "found" after ~10 s, and `FAKE_CHAIN_FAIL_RATE` makes some fail. Choose adapters by config (`CHAIN_ANCHOR`, `BLOCKCHAIN_PROVIDER`). No code outside the adapters names a vendor.
- [ ] **Confirmation job** (`@nestjs/schedule`; interval, `CONFIRMATION_DEPTH`, retry and time limits in `constants.ts`):
  - checks the `PENDING` checkpoint through `BlockchainProvider.getTxStatus`;
  - at the required depth, marks the checkpoint and all its events `CONFIRMED` (earned points move pending → spendable);
  - if the checkpoint is rejected or times out, rebuilds it with the same epoch and resubmits; events never confirm without a confirmed checkpoint.
  - No Redis or queue for the MVP.
- [ ] `getEvent`, `listEvents`, `getMerchantOverview`, `listMerchantCustomers`.
- [ ] `seedDemoData` (404 when `NODE_ENV=production`). **Local development and walkthroughs rely on it**, so make it rich and idempotent:
  - a merchant;
  - several campaigns (at least one PER_VISIT and one PER_AMOUNT);
  - customers identified by email or phone, with memberships across campaigns;
  - earn/redeem history, including one customer just one earn away from a reward.
  - Seed values (names, contacts, password) come from a seed fixture file or env, not inline literals.

**CP3: Sat 12 Dec 22:00 EAT**
- [ ] Real adapters, once chain milestone K2 (below) is done:
  - `CardanoChainAnchor` (`CHAIN_ANCHOR=cardano`) builds and signs the **checkpoint transaction** (spend the state UTxO, new header datum, thread token returned, Settings as a reference input) through the repo's `cardano/off-chain/` package (see Chain work);
  - `DemeterBlockchainProvider` (`BLOCKCHAIN_PROVIDER=demeter`) submits and queries via Demeter's Blockfrost-compatible API on preprod, and reads the current state datum for `getBalanceProof`.
  - Secrets from env only. **No personal data** on-chain: roots only.
- [ ] Admin endpoints (P2) if time: `listMerchants`, `updateMerchantStatus`, `listChainFailures`.

### Implementation notes

- **Auth:** a JWT carrying `userId`, `role` and `businessId`. Every merchant query is scoped to `businessId` (another merchant's IDs → 404, not 403, so their existence isn't revealed). Hash passwords with bcrypt or argon2.
- **Balance (decision b):** `spendable` = confirmed earned − redeemed; `pending` = earned but not yet CONFIRMED; `total` = spendable + pending. FAILED earns count in neither. Follow the `Balance` schema description exactly.
- **External software:** every outside dependency (chain provider, transaction builder, any future SMS/email/payment service) sits behind an interface named for its capability, with a fake adapter, per CONVENTIONS §4 and §7.
- **Progress:** `rewardsAvailable = floor(spendable / threshold)`; `percent` capped at 100.
- **IDs:** uuid primary keys (CONVENTIONS §6), returned as strings; the contract only requires `string`. The `customerCode` and `joinCode` are separate short codes. Timestamps in ISO 8601 UTC.
- **Constants:** error codes, the `Idempotency-Key` and `X-Customer-Token` header names, roles, pagination limits, confirmation depth, job interval, retry limits, fake-adapter timings and code formats all come from `common/constants.ts`. Business tunables come from `config/`.
- **CORS:** allow `http://localhost:5173`.

### Chain work: the ledger checkpoint validator (also yours)

**Change of design (11 Dec, 20:13):** per-customer CIP-113 positions are replaced by an off-chain ledger checkpointed to Cardano (PRD, "Chain cost and the checkpoint model" and "Cardano integration"). Before anything else:
- **Preserve, then remove:** push the CIP-113 `loyalty_points` work as it stands to a branch `archive/cip113-positions`, then remove that module from `feat/backend` (on-chain, off-chain, tests). **Ask the human before deleting anything.** Keep the Settings work: it carries over.
- **Spec first:** `cardano/spec/ledger-checkpoints.md` (skeleton written; complete its TODOs). `cardano/spec/loyalty-points.md` is superseded.
- **Measure first:** `tmp/sm-preflight-checklist.md` §8 (round 3), on the devnet.

Ask for Cardano Dev Skills first (§0.1); use `write-validator`, `review-contract`, `build-transaction` and `setup-devnet`.

**Sources:**
- ContractsLibrary (`input-output-hk/contracts-library`): **Settings** (the issuer key the validator trusts, read as a reference input), following the `cardano-init --contracts-library` template you already proved in round 1.
- `aiken-lang/merkle-patricia-forestry`: the Aiken library (on-chain proof checks) and `@aiken-lang/merkle-patricia-forestry` on npm (off-chain trees and proofs).

Credit the libraries in the README: what was used, what is new.

**Milestones** (re-planned 11 Dec, 20:30):

| # | When (EAT) | Done when |
|---|---|---|
| **K0** | Fri 11 Dec 23:00 | Checklist §8 done and reported (checkpoint fee, proof-check cost). Spec complete. CIP-113 module archived and removed (with the human's OK) |
| **K1** | Sat 12 Dec 10:00 | Aiken: one-shot **thread-token** policy and the **checkpoint validator** (spec §3). `aiken check` passes with a passing test per allowed transition and a failing test per rule (spec §5). `just build` writes the blueprint |
| **K2** | Sat 12 Dec 17:00 | `cardano/off-chain/` exports `buildInitTx`, `buildCheckpointTx`, `buildStateTree`, `proveMembership` and `verifyMembership` (spec §6), with tests. **The devnet end-to-end test passes:** init → checkpoint 1 → checkpoint 2 → each forbidden transition rejected → a membership proof verified against the on-chain root |
| **K3** | Sat 12 Dec 22:00 (= CP3) | On **preprod**: thread-token policy ID, validator address and Settings UTxO in the README; `CardanoChainAnchor` + `DemeterBlockchainProvider` wired; smoke test passes with `CHAIN_ANCHOR=cardano` |
| **Stretch** | Sun 13 Dec 15:00 | An on-chain proof check: a transaction that verifies a membership proof against the state datum (the first step of the v2 claim). Only if K3 is done |

**Rules:**
- **Signing material:** the platform's signing material comes from env only (`cardano/off-chain/.env.local` / `backend/.env`, never committed). Its variable names go in `.env.example` with empty values.
- **No customer keys:** never generate, store or log customer keys or seed phrases.
- **Backend imports:** the backend uses the off-chain package's exported functions (e.g. a `file:../cardano/off-chain` dependency). It never reaches into `cardano/on-chain/` source or hand-copies script bytes; scripts come from the blueprint, per `AGENTS.md`.
- **Required by the repo checklist:** `just build` and `just test` at the root pass, **including the devnet end-to-end test**; there are tests for your own validators; and the validators are on preprod with addresses and policy IDs in the README.
- **Fallback:** if K1 isn't done by **Sat 12 Dec 13:00**, stop and ask the human about baking the issuer key hash into the validator as a parameter instead of reading Settings. The API and adapters stay the same.

### Done for the backend (each checkpoint)

```bash
just -f backend/Justfile test            # unit and contract tests pass, including response validation
just build && just test                  # root: aiken check, off-chain tests, devnet end-to-end (from K1/K2 on)
PW=testpass123 bash docs/api/smoke.sh    # against your running backend: every step succeeds; the script
                                         # earns print NOT_SUBMITTED, the first redeem POINTS_CONFIRMING (express),
                                         # then it waits, redeems, the last redeem prints INSUFFICIENT_POINTS,
                                         # and the balance proof prints verified: true
```

---

## 4. FRONTEND agent

**Goal:** a mobile-first web app that covers every screen in BUILDMAP §5, built against the Prism mock, and that works against the real backend just by changing `VITE_API_BASE_URL`.

### Layout

```
frontend/
  Justfile            # recipes: dev, build, test, types (openapi-typescript)
  package.json
  .env.example        # VITE_API_BASE_URL=http://127.0.0.1:4010
  src/api/schema.d.ts # GENERATED from docs/api/openapi.yaml; never hand-edit
  src/api/
    schema.d.ts       # GENERATED (see above)
    api.ts            # the Api interface: one method per operationId, typed from schema.d.ts. Components depend on THIS.
    http-api.ts       # createHttpApi(): implements Api with axios (baseURL, auth headers, error mapping). The only file importing axios.
    mock-api.ts       # optional in-memory Api for component tests
    api-context.tsx   # <ApiProvider api={...}> and useApi() hook
  src/components/     # atomic, one component per file (see Rules)
  src/routes/ ...     # pages: compose components, call useApi()
```

Run the mock while developing: `npx @stoplight/prism-cli mock docs/api/openapi.yaml -p 4010`. To see error responses, send a `Prefer: code=409` header (or 400, 401, 404).

### Tasks by checkpoint

**CP1: Fri 11 Dec 18:00 EAT**
- [ ] Vite + React + TS app, routing, layout, mobile-first styles; `.env.example`.
- [ ] Generated types plus the **API abstraction**:
  - `Api` interface with one method per `operationId` (e.g. `createCampaign(body: CampaignInput): Promise<Campaign>`);
  - an axios implementation in `http-api.ts` with interceptors for `Authorization` / `X-Customer-Token`;
  - `ApiProvider` + `useApi()`;
  - a shared error helper that maps `error.code` to UI behaviour (BUILDMAP §5 table).
- [ ] `/login` and `/register`; session restore via `getMe` on load; 401 → `/login`.
- [ ] `/campaigns`, `/campaigns/new` and `/campaigns/:id`: list, create, pause or resume, QR code rendering `campaign.joinUrl`.
- [ ] `/profile`.
- [ ] `/join/:joinCode` (no login): campaign info, name, **email or phone (required; a toggle between the two)**, **consent checkbox**; store `customerToken` in localStorage; then `/me`.
- [ ] `/me`: customer QR (`customer.qrPayload`), **confirmed points and pending points** (e.g. "8 points · 2 on the way"), progress bar (confirmed segment solid, pending segment striped or lighter), rewards available, recent activity.

**CP2: Sat 12 Dec 13:00 EAT**
- [ ] `/counter` (**the most important screen**):
  1. scan the customer's QR or type the code → `lookupCustomer`;
  2. choose the membership;
  3. **Earn** (amount input only when the rule is PER_AMOUNT) / **Redeem** (enabled when `balance.total >= rewardThreshold`).
- [ ] **One new `Idempotency-Key` (UUID) per button press, reused on automatic retry.** Disable the button while the request is in flight.
- [ ] **Chain status UX (decision b + checkpoints):**
  - after earn, show "+N points · queued for Cardano" and **don't poll** (an event waits up to a checkpoint window, an hour in production); the membership's `pending` shows them;
  - on `/activity` and `/me`, each event shows its `ChainStatusBadge`; refresh on screen open;
  - on `FAILED`, show "Couldn't record on Cardano. These points weren't added." with a retry hint.
- [ ] **Redeem flow:**
  - Redeem is disabled only when `total < rewardThreshold`;
  - 201: show the reward as redeemed (hand it over now) with "recorded on Cardano at the next checkpoint"; **don't poll**;
  - 409 `POINTS_CONFIRMING`:
    - `details.retryAfterSeconds` ≤ 180: not an error. Show "Recording on Cardano… about a minute", poll the membership (`lookupCustomer`) every 5 s until `balance.spendable >= rewardThreshold`, then call redeem again **with a new `Idempotency-Key`**. Give up after 3 minutes with "Still recording, try again shortly";
    - longer: show "These points confirm at the next checkpoint, in about N minutes" and don't auto-retry;
  - 409 `INSUFFICIENT_POINTS`: show `details.spendable` / `details.required`.
- [ ] `ChainStatusBadge` component: NOT_SUBMITTED ("Queued") / PENDING ("Confirming") / CONFIRMED ("Confirmed") / FAILED ("Failed"), plus an explorer link when `explorerUrl` is set. **Never show NOT_SUBMITTED, PENDING or FAILED as confirmed.**
- [ ] `/dashboard` (`getMerchantOverview`) and `/activity` (`listEvents`, cursor pagination).

**CP3: Sat 12 Dec 22:00 EAT**
- [ ] Switch `VITE_API_BASE_URL` to the real backend; fix any mismatches. Report contract problems; don't work around them.
- [ ] Polish: loading, empty, success, pending and error states for every screen (PRD non-functional requirements).
- [ ] `/me/verify/:membershipId` (**Verify on Cardano**, `getBalanceProof`): checkpoint epoch, confirmed time and explorer link; a clear `verified` badge; the balance as recorded in that checkpoint; "Download receipt" saves the response as JSON. If 404, show "Your points will appear in the next checkpoint". Link to it from `/me`.
- [ ] `/admin` (P2) if time.

### Rules

- **Atomic components:**
  - one component per file, small and single-purpose (`ChainStatusBadge`, `PointsSummary`, `ProgressBar`, `QrCode`, `CustomerLookupForm`, ...);
  - **never define a component inside another component's body**, and don't inline sub-components in the same file;
  - compose through props and `children`;
  - components that only display data take props and make no API calls; pages (routes) fetch through `useApi()` and pass data down.
- **API abstraction:** components and pages never import axios or build URLs. They use the `Api` interface through `useApi()`. Only `http-api.ts` knows about HTTP, so tests can inject a mock `Api`.
- Use only fields defined in the contract. If a screen needs more, report it; don't fake it.
- Never send a points amount; the server calculates points.
- Show `error.message` to users; branch logic on `error.code`.
- Regenerate types after any contract change (`just -f frontend/Justfile types`); fix the type errors that result.

### Done for the frontend (each checkpoint)

```bash
just -f frontend/Justfile build    # type-checks and builds with no errors
just -f frontend/Justfile test     # component and logic tests pass
```

Then click through the full end-to-end flow manually against the mock (CP1, CP2) or the real backend (CP3+):
1. register → create campaign → open the QR link in another browser profile;
2. join → `/me`;
3. back as the merchant: `/counter` → earn twice (points show as queued) → redeem (shows "Recording on Cardano…", then completes on its own) → redeem again blocked → dashboard updates;
4. as the customer: `/me` → Verify on Cardano → verified, receipt downloads.

---

## 5. Checkpoint protocol

At each checkpoint time (BUILDMAP §6):

1. Run your "Done" commands. Fix failures before anything else.
2. Commit and push your branch.
3. Post a short report:

```
CHECKPOINT: CP<n> · <BACKEND|FRONTEND>
Done: <operationIds or screens finished>
Not done: <what's missing and why>
Tests: <command> → <pass/fail counts>
Smoke / manual flow: <result>
Contract issues: <none | list, with proposed change>
Needs from the other side: <none | list>
```

If you're behind, finish the **P0** items for the current checkpoint before starting anything new.

---

## 6. Stop and ask (don't guess) when

- your role, branch or stack isn't clear from your task prompt;
- the contract is missing something you need, or seems wrong;
- a task requires editing outside your directory (root `Justfile`, `cardano/on-chain/`, `cardano/off-chain/`, `cardano/devnet/`, `docs/`);
- you'd need a secret, API key or seed phrase that isn't in your environment;
- something the PRD lists as open comes up. Already decided: ledger **b**; chain model **off-chain ledger checkpointed to Cardano** (hourly; express checkpoints capped); custody **platform-operated ledger with public checkpoints and proof receipts** (self-custody is v2); customer identifier **email or phone**; **multiple campaigns** per business with no tier limits;
- you're about to write Cardano-specific code and Cardano Dev Skills aren't available (§0.1);
- a test fails and the fix would change behaviour the contract or PRD defines.

---

## 7. Human setup before starting the agents

Done once on `main` by a person, not by an agent:

- [ ] Commit `docs/`, `.gitignore`, `cardano/off-chain/package-lock.json` and `cardano/on-chain/aiken.lock` to `main`.
- [ ] Add root `Justfile` recipes so agents never need to edit it:
  - `frontend` → `just -f frontend/Justfile dev`
  - `backend` → `just -f backend/Justfile dev`
  - `api-mock` → `npx @stoplight/prism-cli mock docs/api/openapi.yaml -p 4010`
- [ ] Create `feat/backend` and `feat/frontend` from that commit.
- [ ] Give each agent its role, branch, and this file's path in its task prompt.



