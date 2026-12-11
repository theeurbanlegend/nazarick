# JiraniPoints: Product and Technical Specification with Versioning Roadmap

> **JiraniPoints**: a Cardano-powered digital loyalty platform for African small businesses. *Make every visit count.*
> Cardano DevX Hackathon 2026 · Hackathon MVP · Version 1.0 · 10 December 2026

**Contents**

- [About us](#about-us)
  - [Abstract](#abstract)
  - [Problem identified](#problem-identified)
  - [Solution](#solution)
  - [Market opportunity](#market-opportunity)
  - [Business model](#business-model)
  - [Differentiation](#differentiation)
- [This document](#this-document)
  - [Structure](#structure)
  - [Work cadence](#work-cadence)
- [Merchant features](#merchant-features)
- [Staff features](#staff-features)
- [Customer features](#customer-features)
- [Admin features](#admin-features)
- [Demo acceptance criteria](#demo-acceptance-criteria)
- [Technical specifications](#technical-specifications)
  - [Technical architecture](#technical-architecture)
  - [Diagram](#diagram)
  - [Data model](#data-model)
  - [API surface](#api-surface)
  - [Cardano integration](#cardano-integration)
  - [Languages and frameworks used](#languages-and-frameworks-used)
  - [Non-functional requirements](#non-functional-requirements)
  - [Security considerations](#security-considerations)
- [Key risks and mitigations](#key-risks-and-mitigations)
- [Open decisions](#open-decisions)
- [Future versions](#future-versions)
- [Sources](#sources)

---

# About us

**Team:** _[names, roles and emails go here; also required in README.md]_

## Abstract

JiraniPoints helps small businesses attract repeat customers by replacing paper stamp cards and fragmented reward schemes with a simple digital loyalty experience.

Merchants create reward campaigns, customers join using a QR code, and eligible purchases earn points that can later be redeemed for merchant-defined rewards. The loyalty ledger is checkpointed to Cardano, so every customer can verify their balance and nobody, the platform included, can rewrite the history unseen.

## Problem identified

Independent businesses such as barbershops, salons, cafés, restaurants, boutiques and car washes rely on repeat visits. Most lack affordable tools to run loyalty programmes or to understand whether those programmes are working.

- **Paper cards** are easy to lose or manipulate.
- **Larger loyalty platforms** can be costly or disconnected from local merchant workflows.

## Solution

A low-friction, merchant-funded loyalty tool:

- **Merchants** create a campaign with an earning rule and a reward threshold, and share a join QR code or link.
- **Customers** join by scanning the code (no Cardano wallet needed for the first interaction), see their points and progress, and present a QR code to earn or redeem.
- **Staff** identify the customer at checkout, record eligible purchases and redeem rewards. Points are calculated on the server, and each reward can be redeemed only once.
- **Cardano** holds a tamper-evident record: the ledger is checkpointed to Cardano as hash-linked headers carrying the Merkle roots of all balances and events. Customers can verify their balance against the latest checkpoint, and each event links to its checkpoint transaction.

## Market opportunity

- **Opportunity:** a low-friction, merchant-funded loyalty tool with a clear subscription model and a Cardano-backed audit trail.
- **Initial segment:** independent barbershops, salons, cafés, restaurants, boutiques and car washes in Kenya.
- **Market size:** Kenya has more than **7.4 million** micro, small and medium enterprises, which account for a large share of employment across retail, manufacturing, agriculture and services (The Standard).
- **Digital-ready merchants:** according to Mastercard's SME Confidence Index, **95%** of Kenyan SMEs now accept mobile payments (Citizen Digital).
- **Under-served:** in neighbouring Tanzania, a 2022 survey found only **18%** of SMEs had a formal customer loyalty programme (MIT Solve). It's an older figure from another country, used here as an indicator.
- **Ecosystem fit:** "On-chain loyalty points" is one of the dApps on the hackathon organisers' "Build where Cardano DeFi is short" list. It sits in the Incentives & Points category, which scored **28.8/100** in AlphaGrowth's Cardano DeFi audit, the weakest category on that list.

## Business model

Proposed pricing to test with merchants. These are **not validated market rates**.

| Tier | Price (approx.) | Includes |
|---|---|---|
| Free | KSh 0 | One basic campaign and limited monthly activity |
| Growth | ~KSh 1,500/month | Multiple campaigns, branding and basic analytics |
| Business | ~KSh 4,000/month | Multiple locations, staff accounts and advanced reporting |

**In the MVP, tier limits (campaign count, monthly activity) are not enforced.** The tiers are for the pitch and pricing validation.

**Validation:** test willingness to pay through short merchant interviews and a pilot with 3–5 businesses before treating pricing or demand as proven.

**Unit economics (to fill in with the day's rates for the pitch):**

| Line | Per paying merchant, per month |
|---|---|
| Revenue | Subscription: KSh 1,500 (Growth) or KSh 4,000 (Business) |
| Chain cost | Platform checkpoints per month × fee per checkpoint × ADA price, **shared across all merchants**; plus this shop's express checkpoints (capped, covered by the express-redeem fee) |
| Customer deposits | None: no per-customer state on-chain |
| Other variable cost | Hosting and Demeter provider share |
| **Margin** | Revenue − chain cost − other variable cost |

- **Chain cost follows time, not stamps.** One checkpoint per hour (empty hours skipped) ≈ 720 a month × **0.255 ADA** (measured on devnet with the validator as a reference script; confirm on preprod) ≈ 183 ADA ≈ **KSh 5,700 (≈$44) a month for the whole platform**, at ADA ≈ $0.24 and $1 ≈ KSh 130. The fee doesn't depend on how many balances or events a checkpoint covers (measured with 10 to 100,000 leaves). One-off: an ≈11.5 ADA deposit for the reference-script UTxO:

  | Shops on the platform | Chain cost per shop per month | Share of a KSh 1,500 subscription |
  |---|---|---|
  | 5 (pilot, subsidised) | ~KSh 1,150 | 76% |
  | 20 | ~KSh 290 | 19% |
  | 40 | ~KSh 145 | 10% |
  | 100 | ~KSh 57 | 4% (7.6% if ADA doubles) |
  | 500 | ~KSh 11 | under 1% |

- **Express lane:** a reward that needs points still pending can trigger an early checkpoint (≈0.255 ADA ≈ KSh 8). Capped per shop per month and priced as a small express-redeem fee (~KSh 10), so it never eats into the base budget.
- **ADA price:** a rolling ADA reserve, topped up when subscriptions are billed, absorbs short spikes; a sustained rise triggers repricing rather than a slower cadence than promised.
- **Why not per-customer tokens:** measured on devnet, per-customer CIP-113 positions cost ≈KSh 560–1,140 a month in fees for a busy shop (300 stamps, 30 rewards) and lock ≈1.44 ADA (≈KSh 45) per member. See [Chain cost and the checkpoint model](#chain-cost-and-the-checkpoint-model).
- **Break-even:** fixed monthly costs ÷ average margin per paying merchant = paying merchants needed. Show this as one number in the pitch.

## Differentiation

- **For merchants:** an easy way to encourage repeat visits, run rewards and see basic customer-retention activity.
- **For customers:** a simple digital record of points and rewards, without carrying paper cards.
- **For the ecosystem:** a practical consumer and business use case for Cardano, rather than a token with no clear utility.
- **Compared with what exists:** harder to lose or manipulate than paper cards; cheaper and closer to local merchant workflows than large loyalty platforms.

**Existing alternatives in Kenya** (judges will ask; answer first):

| Alternative | What it is | How JiraniPoints differs |
|---|---|---|
| Paper stamp cards | Free, but easy to lose or fake | Digital, can't be faked, no printing |
| M-Zawadi | Card-less loyalty points for small merchants such as barbers and mama mboga. Its founder cited ~$5 per physical loyalty card as a barrier | Points rules and history verifiable on Cardano; points survive the provider |
| tappi | Digital services for merchants inside the M-PESA for Business app; targets 300,000 of its users | Loyalty-first; balances verifiable against public Cardano checkpoints |
| NAWIRI | Loyalty platform for manufacturers (scratch-code coupons) | Built for independent shops, not brands |

**Why Cardano (the part competitors can't copy cheaply):**
1. **A public notary:** every checkpoint is timestamped and ordered on a public ledger. Nobody, the platform included, can backdate, reorder or quietly edit the loyalty record afterwards.
2. **Rules enforced by code:** our validator only accepts an issuer-signed checkpoint that extends the previous one, so history is append-only by construction.
3. **Customers can check for themselves:** each customer can verify their balance against the root on Cardano, without trusting the shop or us.
4. **Neutral ground:** shops on the same street can share one points programme because the record lives somewhere none of them controls.
5. **Predictable cost:** Cardano fees are deterministic, so a fixed checkpoint cadence is a budget line, not a variable cost.
6. **A way out (v2):** customers can prove their balance on-chain and claim it to their own wallet, so points outlive the app.

---

# This document

## Structure

This document contains the versioning of the product. The versioning system helps plan and prioritise resources across the development lifecycle.

- **Merchants (M):** business owners who create campaigns, configure rewards, issue points after purchases and review activity.
- **Staff (S):** merchant staff who verify a customer and record an eligible purchase or redemption, subject to merchant permissions.
- **Customers (C):** people who join a merchant programme, view points and available rewards, and present a QR code when earning or redeeming.
- **Admins (A):** platform administrators who review merchant accounts and monitor platform activity. Admin functionality can be minimal in the MVP.

Each user story has an acronym and number for easy reference (e.g. **MUS-1.2**). Stories are left **without an ID** until they are scheduled into a version. Upgraded stories keep the same ID. Each v1 story notes the functional requirement (FR) from the original MVP PRD that it covers.

## Work cadence

| Version | Window | Goal |
|---|---|---|
| **v1: Hackathon MVP** | Thu 10 – Sun 13 Dec 2026 (submission Sun 13 Dec 18:00 UTC / 21:00 EAT; checkpoints in `docs/api/BUILDMAP.md` §6) | One complete loyalty journey, from campaign creation to reward redemption, with events recorded on Cardano preprod |
| Validation | After the hackathon | Merchant interviews and a pilot with 3–5 businesses |
| **v2 / v3** | After the pilot | Scope chosen from pilot feedback (see [Future versions](#future-versions)) |

**v1 build sequence:**

1. Agree the chain model and event lifecycle; scaffold the database and authentication.
2. Build the merchant profile and campaign CRUD.
3. Build the customer join flow and the QR/customer identifier.
4. Implement earn and redeem APIs, with transactional ledger updates and idempotency.
5. Integrate Cardano preprod submission and transaction status handling.
6. Connect the dashboard and customer views, seed demo data and rehearse the end-to-end demo.

---

# Merchant features

## Merchant v1

**MUS-1.1:** *As a merchant, I want to register, sign in and sign out, so that only I can manage my business's loyalty programme.* (FR-01)

- **Acceptance criteria:**
  - Merchants can register, sign in and sign out.
  - A merchant account is associated with one business in the MVP.

**MUS-1.2:** *As a merchant, I want to set up my business profile, so that customers recognise my business when they join.* (FR-02)

- **Acceptance criteria:**
  - Merchant can set business name, category, location, logo/avatar and contact details.

**MUS-1.3:** *As a merchant, I want to create, edit, pause and view a loyalty campaign, so that I control how customers earn and what they can redeem.* (FR-03)

- **Acceptance criteria:**
  - Required fields: campaign name, points earning rule, reward threshold, reward description and status. Terms are optional.
  - A paused campaign can't award or redeem points, and the UI says so clearly.

**MUS-1.4:** *As a merchant, I want a join QR code or shareable link for my campaign, so that customers can sign up in seconds.* (journey step 3)

- **Acceptance criteria:**
  - The platform generates a campaign join QR code and a shareable join link.

**MUS-1.5:** *As a merchant, I want a dashboard of my programme's activity, so that I can see whether it's working.* (FR-09, FR-12)

- **Acceptance criteria:**
  - Shows enrolled customers, points issued, rewards redeemed, recent activity and campaign status.
  - Every earn and redemption event in the history has a unique ID, timestamp, merchant, customer, points change, actor and status.

**MUS-1.6:** *As a merchant, I want to see the Cardano transaction behind each loyalty event, so that I can verify the record independently.* (FR-10, FR-11)

- **Acceptance criteria:**
  - Each recorded event shows its chain status (pending, confirmed or failed), network and transaction hash.
  - A failed chain submission never appears as confirmed.

## Merchant v2

- Branding and basic analytics (Growth tier).
- Multiple locations and advanced reporting (Business tier).

---

# Staff features

## Staff v1

**SUS-1.1:** *As a staff member, I want to find a customer by scanning their QR code or entering their customer code, so that I credit the right account.* (FR-05)

- **Acceptance criteria:**
  - Each enrolled customer has a unique customer ID and a QR/code that retrieves the correct loyalty account.

**SUS-1.2:** *As a staff member, I want to record an eligible purchase, so that the customer earns points.* (FR-06, FR-10)

- **Acceptance criteria:**
  - The backend checks the campaign is active and applies the earning rule. **Points are calculated on the server; the browser can't choose an arbitrary amount.**
  - An immutable earning event is recorded, and the customer's updated balance is returned.
  - The event is queued for the next Cardano preprod checkpoint, and the UI shows "Queued for Cardano". The new points show as **pending** until a background job sees the checkpoint confirmed; then they become spendable.
  - Retrying the same request doesn't award points twice (idempotency key).

**SUS-1.3:** *As a staff member, I want to redeem a reward for a customer who has reached the threshold, so that they get their reward exactly once.* (FR-07)

- **Acceptance criteria:**
  - The backend checks the **spendable (confirmed)** balance against the threshold before redeeming. If pending points would cover the gap, it commits an express checkpoint (while the shop's monthly express allowance lasts) and the app completes the redemption automatically once it confirms.
  - The deduction takes effect immediately; the redemption is recorded in the next checkpoint.
  - Duplicate or replayed redemption requests are rejected.
  - Insufficient points produce a clear message, not a failed transaction.

## Staff v2

- Staff accounts with merchant-defined permissions (Business tier).

---

# Customer features

## Customer v1

**CUS-1.1:** *As a customer, I want to join a merchant's programme by scanning a QR code, without needing a Cardano wallet, so that signing up is effortless.* (FR-04)

- **Acceptance criteria:**
  - Customer joins through a QR code or link, giving a display name and an **email or phone number** (their identifier). Joining again with the same contact reuses the existing customer.
  - No Cardano wallet is required for the first interaction.
  - Clear consent and privacy messaging is shown at sign-up.

**CUS-1.2:** *As a customer, I want to see my points, my progress to the next reward, available rewards and recent activity, so that I know what I've earned.* (FR-08)

- **Acceptance criteria:**
  - Shows confirmed points, points still confirming, progress to the next reward, available rewards and recent activity.
  - After an earn, new points appear as pending and switch to confirmed without a page reload.

**CUS-1.3:** *As a customer, I want to check my balance against the record on Cardano, so that I don't have to take the shop's or the platform's word for it.*

- **Acceptance criteria:**
  - A "Verify on Cardano" view shows the latest confirmed checkpoint that contains the customer's balance, with its transaction link.
  - The customer can download a proof receipt (the inclusion proof and checkpoint details) that anyone can check independently against the root on Cardano.
  - Points still pending are clearly marked as not yet in a checkpoint.

## Customer v2

*As a customer, I want to move my points into my own Cardano wallet, so that I hold them myself instead of the platform holding them for me.* (ID assigned when scheduled)

- **Acceptance criteria:**
  - From `/me`, the customer connects a CIP-30 wallet. A clear explainer says what changes: they hold the points as CIP-113 tokens; points stay usable only at the issuing merchant; there's no cash value.
  - The customer signs a short message with the wallet to prove they control it. The platform never sees or stores a seed phrase.
  - Requesting a claim **locks** that balance against further in-store redemptions until the claim settles (prevents redeeming and claiming the same points).
  - A claim transaction proves the customer's balance against the state root in the latest checkpoint on Cardano and mints the matching CIP-113 tokens to the wallet. The next checkpoint records the balance as claimed; a claim can't be replayed (claims are keyed by account, not by leaf hash).
  - After claiming, the customer redeems by burning tokens from their own wallet, under the same merchant rules.
  - If the claim transaction fails, the balance stays in the ledger, unlocked, and the customer can retry.
- **Contract impact (when scheduled):** new endpoints, e.g. `POST /customer/claim/challenge` and `POST /customer/claim`, plus a `custody` field (`PLATFORM` | `SELF`) on memberships. These are additive.
- **Related v2 work:** merchant-signed end-of-day attestations of their own subtree, a data replication set (operator, merchant, independent archive, customer receipts), and merchant-led recovery if the operator stops posting checkpoints.

# Admin features

## Admin v1

**AUS-1.1:** *As an admin, I want to review merchant accounts, so that only legitimate businesses run programmes.*

- **Acceptance criteria:**
  - Admin can list merchant accounts and their status. Minimal in the MVP.

**AUS-1.2:** *As an admin, I want to monitor platform activity and chain submission failures, so that I can spot problems early.*

- **Acceptance criteria:**
  - Basic logs of loyalty events and Cardano submission failures are available to admins.

## Admin v2

- Platform-wide metrics for revenue (subscription tiers) and merchant activity.

---

# Demo acceptance criteria

The v1 MVP is done when all of these work end to end. The demo starts from **pre-seeded data** (`POST /dev/seed`: merchant, several campaigns, customers identified by email or phone), and one live join is shown on top.

- [ ] A merchant can sign in and create an active campaign with an earning rule and reward threshold.
- [ ] A customer can join the campaign using a QR code or shareable link.
- [ ] Merchant or staff can identify the customer and award points for a purchase.
- [ ] The backend calculates points; the browser can't choose an arbitrary points amount.
- [ ] After a successful earn, the new points show as pending, then become spendable once their checkpoint confirms on Cardano.
- [ ] A customer who meets the threshold can redeem a reward exactly once.
- [ ] The merchant dashboard shows customer count, points issued, rewards redeemed and recent activity.
- [ ] Loyalty events are linked to a confirmed checkpoint transaction on Cardano preprod, and the UI shows its status and hash.
- [ ] A customer can verify their confirmed balance against the latest checkpoint ("Verify on Cardano") and download the proof receipt.
- [ ] The checkpoint validator's tests show that an unsigned checkpoint, a reused epoch, a broken link to the previous checkpoint and a moved state token are all rejected.
- [ ] Duplicate requests, insufficient points, paused campaigns and failed chain submissions are handled visibly and safely.

---

# Technical specifications

This section describes the architecture and the approach, tools and tech used to deliver the user stories.

## Technical architecture

- **Frontend:** a mobile-first, responsive web app (PWA-style, no native app). The primary merchant workflow must work comfortably on a phone.
- **Backend API:** owns all validation, points calculation, redemption checks and the chain signing/submission boundary. Signing keys and seed phrases are never exposed to the browser.
- **Database:** loyalty ledger and business data. Balance and event updates happen inside a database transaction.
- **Cardano:** the ledger is checkpointed to preprod (see [Chain cost and the checkpoint model](#chain-cost-and-the-checkpoint-model)). Each checkpoint is persisted with a submitted (pending) → confirmed / failed lifecycle, updated by a background job, and retries are idempotent. Earned points become spendable only when their checkpoint is confirmed (decision b, below).

**Engineering decision (recorded 11 Dec 2026): option (b). A confirmed chain transaction is required before earned points are spendable.**

Blockchain confirmation takes longer than a normal API response, so the product shows a pending state and never double-awards points on retry. The flow:

1. **Earn:** the backend validates the request, calculates the points, records the event and **queues it for the next checkpoint** (`NOT_SUBMITTED`, no `txHash` yet). Once the checkpoint is submitted, its events are `PENDING` and share its `txHash`.
2. **Confirm:** a background job regularly asks the blockchain provider (Demeter, or any other, through a `BlockchainProvider` interface) for each pending checkpoint's status. Once it is seen at the required confirmation depth, its events become `CONFIRMED` and their points move from **pending** to **spendable**. After the retry limit, or if the chain rejects it, the checkpoint is rebuilt and resubmitted; events never confirm without a confirmed checkpoint.
3. **Redeem:** checks the **spendable (confirmed)** balance only. The deduction takes effect immediately, so the reward can be handed over and the same points can't be redeemed twice. The redemption is recorded in the next checkpoint and never reversed. If confirmed points fall short but confirmed + pending points cover the reward, nothing is deducted: the backend commits an **express checkpoint** (while the shop's monthly allowance lasts) and answers `POINTS_CONFIRMING`; the app waits for confirmation (about a minute) and redeems automatically.
4. **Frontend:** shows confirmed and pending points separately (e.g. "8 points · 2 on the way"). After an earn it shows "Queued for Cardano"; events show "Confirming" → "Confirmed ✓" as their checkpoint lands. Redeem is enabled whenever the total covers the reward; if some of those points are still pending, the counter shows "Recording on Cardano… about a minute" and completes on its own.
5. **Promise:** points confirm within **1 hour** (the checkpoint window, `CHECKPOINT_WINDOW_MINUTES`, default 60). A live demo uses a window of 2 minutes.

Balance fields in the API: `spendable` (confirmed earned − redeemed), `pending` (earned, not yet confirmed) and `total` (spendable + pending).

## Chain cost and the checkpoint model

**Problem statement (recorded 11 Dec 2026).** In the first design, each customer's points sat in their own on-chain position and every stamp and redemption was a Cardano transaction against it. Chain cost then grew with **usage** while revenue grows with **subscribers**:
- **per-action fees:** ≈0.05–0.07 ADA per stamp even in full batches; ≈0.5 ADA for a redemption sent immediately. A busy shop (300 stamps, 30 rewards a month) cost KSh 560–1,140 a month against a KSh 1,500 subscription;
- **per-member deposits:** ≈1.44 ADA locked permanently per member; 300 members ≈ KSh 13,500 of platform capital per shop;
- **worst at launch:** batching only pays off at platform scale;
- **currency mismatch:** costs in ADA, revenue in shillings.

A solution had to make chain cost per shop **fall** as the platform grows, lock no capital per customer, keep decision (b), keep balances verifiable and auditable, keep a path to self-custody, and leave the API unchanged for the frontend. Target: chain cost under ~10% of a shop's subscription at 100 shops.

**Decision (11 Dec 2026, 20:13): an off-chain ledger with hourly checkpoints to Cardano.** One checkpoint transaction carries the roots of all balances and events, whatever the number of stamps; empty hours are skipped. Cost tracks time: ≈KSh 5,700 a month for the whole platform (0.255 ADA per checkpoint, measured) (≈4% of revenue at 100 shops). No per-member deposits. See [Cardano integration](#cardano-integration) for the on-chain design and the trust boundary, and the cost table in [Business model](#business-model).

Measurements behind the decision (devnet, `tmp/sm-findings.md` §12–13): fixed fee ≈0.50 ADA per transaction; ≈0.022–0.030 ADA per extra position for the CIP-113 core alone (≈0.05 estimated with our logic); max ≈30–46 positions per transaction; min-ADA per position 1.44 ADA with a membership token.

## Diagram

```mermaid
flowchart LR
    M[Merchant] -- "create campaign,<br/>share QR / link" --> API
    C[Customer] -- "scan QR,<br/>join (no wallet)" --> API
    S[Staff] -- "scan customer QR,<br/>earn / redeem" --> API
    API[Backend API<br/>validation, points rules,<br/>idempotency] -- "transactional writes" --> DB[(Database<br/>loyalty ledger)]
    API -- "hourly checkpoint:<br/>state root + events root<br/>(no personal data)" --> CH[(Cardano preprod<br/>checkpoint UTxO)]
    CH -- "pending / confirmed / failed" --> API
    C -- "verify balance<br/>(proof vs on-chain root)" --> CH
    API -- "balances, progress,<br/>tx status + hash" --> M
    API --> C
    A[Admin] -- "review merchants,<br/>monitor failures" --> API
```

## Data model

Starting point for the backend; adapt it to the chosen stack. Either derive balances from ledger events, or keep a cached balance that is updated transactionally and reconciled against the ledger.

| Entity | Fields |
|---|---|
| User | id, email/phone, password hash or auth provider ID, role, createdAt |
| Business | id, ownerUserId, name, category, location, logoUrl, contact, createdAt |
| Campaign | id, businessId, name, earningRuleType, earningRuleValue, rewardThreshold, rewardDescription, status, terms, createdAt |
| Customer | id, displayName, contact identifier (minimal), createdAt |
| Membership | id, campaignId, customerId, pointsBalance (cached), joinedAt, unique(campaignId, customerId) |
| LoyaltyEvent | id, membershipId, businessId, type (EARN / REDEEM / ADJUSTMENT), pointsDelta, purchaseReference, actorUserId, idempotencyKey, createdAt, status, checkpointId |
| Checkpoint | id, epoch, prevHeaderHash, stateRoot, eventsRoot, express (bool), network, txHash, status (NOT_SUBMITTED / PENDING / CONFIRMED / FAILED), submittedAt, confirmedAt, errorCode |
| RewardRedemption | id, membershipId, campaignId, loyaltyEventId, rewardDescriptionSnapshot, status, redeemedBy, redeemedAt |

## API surface

**The source of truth is the contract [`docs/api/openapi.yaml`](api/openapi.yaml)** (25 operations, OpenAPI 3.1), with the build plan in [`docs/api/BUILDMAP.md`](api/BUILDMAP.md). Summary:

| Area | Endpoints |
|---|---|
| System | GET /health |
| Auth | POST /auth/register, POST /auth/login, GET /auth/me |
| Business | GET/PUT /business/profile |
| Campaigns | GET/POST /campaigns, GET/PATCH /campaigns/{campaignId} |
| Public join | GET /public/campaigns/{joinCode}, POST /public/campaigns/{joinCode}/join |
| Customer | GET /customer/me, GET /customer/me/memberships/{membershipId}/proof (customer token) |
| Counter | GET /customers/lookup?code=, POST /loyalty/earn, POST /loyalty/redeem |
| History | GET /loyalty/events, GET /loyalty/events/{eventId} |
| Dashboard | GET /merchant/overview, GET /merchant/customers |
| Admin | GET /admin/merchants, PATCH /admin/merchants/{merchantId}, GET /admin/chain-failures |
| Dev only | POST /dev/seed |

Changes from this PRD's first draft: customers join by **join code** rather than internal campaign ID; customers read their own data through `/customer/me` with a **customer token** rather than a guessable ID in the URL; added a public campaign page, customer lookup by code, session restore, customer and event lists, health, admin and seed endpoints. Earn, redeem and join require an `Idempotency-Key` header. Balances expose `total`, `pending` and `spendable`, so the ledger decision doesn't change the API shape. The checkpoint model added one error code, `POINTS_CONFIRMING` (a redemption that has to wait for pending points), and one endpoint, `getBalanceProof` ("Verify on Cardano").

## Cardano integration

**Chain model (decided 11 Dec 2026, 20:13): an off-chain ledger checkpointed to Cardano.** Supersedes the earlier per-customer CIP-113 positions; see [Chain cost and the checkpoint model](#chain-cost-and-the-checkpoint-model) for why.

- **State on Cardano:** one platform UTxO at the checkpoint validator, marked by a one-shot **thread token**. Its datum is the latest checkpoint header:
  - `epoch` (1, 2, 3, …);
  - `prevHeaderHash` (hash of the previous header, so history can't be swapped out);
  - `stateRoot`: Merkle Patricia Forestry root of all balances, structured as a root of **per-shop subtrees** (scopes audits and future recovery to each shop);
  - `eventsRoot`: root of the events in this checkpoint (for audit);
  - `lastUpdateSlot` (for the v2 recovery timeout).
- **Checkpoint validator (Aiken, with tests):** a new checkpoint must spend the previous state UTxO, be signed by the **issuer key read from a ContractsLibrary Settings UTxO** (reference input; rotatable), carry `epoch + 1` and the correct `prevHeaderHash`, and return the thread token to the same script address. History is append-only by construction.
- **Proofs:** each membership is a leaf (key derived from internal IDs, value = confirmed balance). Proofs are <1 KB, built off-chain with `@aiken-lang/merkle-patricia-forestry`, and checkable on-chain with the matching Aiken library.
- **How it uses ContractsLibrary (the "Tools" criterion):** **Settings** holds the issuer key the checkpoint validator trusts; the v2 claim mints **CIP-113** tokens through the library's `cip113/` helpers. The README will say exactly what we used and added.
- **Trust boundary (stated plainly):** in v1 the platform operates the ledger. Cardano makes it **tamper-evident and publicly checkable**: the record can't be backdated, reordered or rewritten unseen, and each customer can verify their own balance. Cardano does not validate each individual stamp, and it cannot make a merchant honour its points; points are the merchant's promise. The v2 exit (claim to self-custody) and merchant-led recovery remove the dependence on the platform.
- **Not chosen:**
  - per-customer CIP-113 positions (built and measured on devnet; cost tracks stamps and members);
  - per-customer seed phrases;
  - a database with no public record (customers can't verify; "why Cardano" collapses);
  - Hydra (operationally heavy for a pilot; a future option).
- **Fallback if Settings slips:** bake the issuer key hash into the validator as a parameter and log "rotate via Settings" as v2. The API doesn't change.
- **Either way:** the backend reaches the chain only through the `ChainAnchor` / `BlockchainProvider` interfaces.

- Use Cardano preprod and test assets only for the hackathon demonstration.
- Keep customer personal information off-chain. Checkpoints carry only roots; tree keys derive from internal IDs. No names, phone numbers, emails or purchase details anywhere on-chain.
- The backend owns validation and the signing/submission boundary. Never expose signing keys or seed phrases to the browser.
- Persist a chain transaction record with a reliable pending/confirmed/failed lifecycle, and design retries to be idempotent.
- Access the chain only through a `BlockchainProvider` interface (submit a transaction, get its status and confirmations). Demeter's Blockfrost-compatible API is the first adapter; a fake adapter serves tests and local development. Nothing outside the adapter mentions a vendor.
- Don't present points as cash, an investment, or universally spendable. They are promotional rewards redeemable under the issuing merchant's rules.

## Languages and frameworks used

| Architecture | Choice | Notes |
|---|---|---|
| Front-end | React + Vite, responsive / PWA-style; axios for HTTP | Mobile-first; no native app in the MVP |
| Backend | NestJS (TypeScript), per `docs/api/CONVENTIONS.md` | Owns validation and chain submission |
| Database | PostgreSQL via TypeORM (`pg`) | Transactions around balance and event updates |
| Smart contracts / off-chain | Aiken + MeshJS (cardano-init scaffold); ContractsLibrary Settings; Aiken + npm Merkle Patricia Forestry | Checkpoint validator and thread token; CIP-113 for the v2 claim |
| Chain provider | Demeter on preprod; Yaci DevKit for local devnet tests | |
| Authentication | Merchant sign-in (email/phone); customers join without a wallet | Customer identifier is an open decision |
| Hosting | _TBD_ | |

## Non-functional requirements

- Mobile-first responsive UI; the primary merchant workflow works comfortably on a phone.
- Role-based access control: merchants and staff can only access their own business's data.
- Server-side validation for all points calculations and redemption checks.
- Idempotency for earn and redeem requests; database transaction around balance and event updates.
- Store only necessary customer data, with clear consent and privacy messaging.
- Readable loading, empty, success, pending and error states.
- Basic logging for loyalty events and Cardano submission failures.

## Security considerations

- **Reward abuse:** server-side calculations, staff permissions, event logs and redemption idempotency.
- **Replay and duplicates:** idempotency keys on earn and redeem; unique(campaignId, customerId) memberships.
- **Key custody:** signing happens only in the backend; no keys or seed phrases in the browser. Customers have **no keys at all** in v1, so there are no customer secrets to leak.
- **Checkpoint rules:** the validator accepts only an issuer-signed checkpoint with `epoch + 1`, the correct `prevHeaderHash`, and the thread token returned to the script address. Negative tests cover each rule, plus thread-token minting (exactly one, once).
- **Issuer key:** held only by the backend signer; its hash lives in the Settings UTxO so it can be rotated.
- **Tamper evidence:** checkpoints are append-only and public; every customer holds a proof receipt of their confirmed balance.
- **Privacy:** no personal data on-chain; minimal customer data off-chain.
- **Chain failures:** failed submissions are visible and retried safely, never shown as confirmed.

---

# Key risks and mitigations

| Risk | Mitigation |
|---|---|
| Wallet friction | Customers join with no wallet and no keys; Cardano runs in the background; balances are verifiable without a wallet; optional claim to their own wallet in v2 |
| Chain latency or failure | Show submitted/confirming/failed status; points spendable only once confirmed; the background job retries submission and status checks; idempotency prevents duplicate events. Keep the demo threshold low and the confirmation depth small, so points confirm within a minute on preprod |
| Chain cost grows with usage | Solved by design: checkpoints cost per time, not per stamp or member (see the cost table in [Business model](#business-model)). Express checkpoints are capped and priced |
| Operator trust | Tamper-evident public checkpoints and customer proof receipts in v1; the trust boundary is stated plainly; self-custody exit and merchant-led recovery in v2 |
| ADA price swings | Rolling ADA reserve; repricing on sustained rises; deterministic fees make the budget predictable |
| Provider lock-in or outage | All chain access goes through a `BlockchainProvider` interface (Demeter is one adapter); another provider can be swapped in by config |
| Reward abuse | Server-side calculations, staff permissions, event logs and redemption idempotency |
| Unclear token economics | Keep points non-transferable and merchant-specific in the MVP; avoid speculative token features |
| Merchant adoption | Keep setup short, make QR enrolment easy and validate the workflow with real small-business operators |
| **Hackathon fit** _(added)_ | The judged commit needs validators on preprod with their own tests, and the Tools criterion checks correct use of cardano-init and ContractsLibrary. Metadata-only anchoring would leave no validator to judge, so checkpoints are enforced by our own Aiken validator (append-only, issuer from ContractsLibrary Settings), with tests |

---

# Open decisions

- ~~Which Cardano implementation is simplest and safest for the chosen loyalty model?~~ **Decided 11 Dec (revised 20:13): an off-chain ledger checkpointed to Cardano**, replacing per-customer CIP-113 positions after devnet measurements (see [Chain cost and the checkpoint model](#chain-cost-and-the-checkpoint-model)).
- ~~Who holds points for wallet-less customers, and how strong is the custody guarantee in v1?~~ **Decided 11 Dec: the platform operates the ledger; balances are verifiable against public checkpoints and customers get proof receipts. Self-custody exit and recovery are v2.**
- ~~Maximum confirmation delay?~~ **Decided 11 Dec: points confirm within 1 hour** (hourly checkpoints; 2 minutes for the live demo).
- ~~Express redemptions?~~ **Decided 11 Dec: an early checkpoint for a reward that needs pending points, capped per shop per month and priced as an express-redeem fee.**
- ~~Launch cadence?~~ **Decided 11 Dec: hourly from launch, subsidised during the pilot** rather than slower confirmation.
- ~~Are loyalty points spendable immediately after the internal ledger commit, or only after chain confirmation?~~ **Decided 11 Dec: only after chain confirmation (option b).** See [Technical architecture](#technical-architecture).
- ~~Which customer identifier?~~ **Decided 11 Dec: email or phone,** required at join. The demo relies on **pre-seeded data** (`POST /dev/seed`) so it doesn't depend on live typing. The generated `customerCode` stays as the QR and counter lookup code.
- ~~One campaign per business, or multiple?~~ **Decided 11 Dec: multiple campaigns per business.** It's a proof of concept, so no plan limits on campaign count are enforced.

---

# Future versions

These are candidates drawn from the MVP's non-goals and pricing tiers. None is committed until the pilot validates it.

## Version 2

- Branding and basic analytics (Growth tier), and enforcing each tier's limits (e.g. campaign count, monthly activity). v1 allows multiple campaigns with no limits.
- Staff accounts with permissions; multiple locations; advanced reporting (Business tier).
- **Claim to self-custody:** customers connect a CIP-30 wallet, prove their balance against the latest checkpoint and receive CIP-113 tokens (see [Customer v2](#customer-v2)).
- **Merchant-signed checkpoints and recovery:** merchants sign their subtree off-chain at end of day; if the operator stops posting checkpoints (or skips a shop for N checkpoints), the merchant can take over its subtree.
- **Shared points across neighbouring shops** (coalition programmes), using per-shop subtrees.

## Version 3

- M-Pesa integration (real-money payments are out of scope for the MVP).
- Native iOS/Android app.
- Multi-branch enterprise permissions, advanced segmentation, automated marketing and POS integrations.
- Mainnet deployment.

**Out of scope until explicitly decided:** cash-out, exchange, or transfer of points between unrelated merchants. Points remain merchant-specific promotional rewards.

---

# Sources

- Kenya MSMEs (7.4 million): https://www.standardmedia.co.ke/sports/amp/sci-tech/article/2001549539/tech-firms-rush-to-put-small-shops-online-as-market-race-intensifies
- 95% of Kenyan SMEs accept mobile payments (Mastercard SME Confidence Index): https://citizen.digital/article/airtel-money-deepens-support-for-small-businesses-with-bizna-wallet
- 18% of Tanzanian SMEs with a loyalty programme (2022 survey): https://solve.mit.edu/solutions/85553
- M-Zawadi: https://techweez.com/2016/03/23/m-zawadi-launch/
- tappi on M-PESA for Business: https://techpoint.africa/news/tappi-solution-grow-mpesa-businesses/
- NAWIRI: https://www.businessdailyafrica.com/bd/sponsored/how-nawiri-s-digital-loyalty-platform-is-revolutionizing-consumer-engagement--4404182
- CIP-0113 live on mainnet (7 Oct 2026): https://cryptobriefing.com/cardano-cip-0113-token-compliance-standard/
- Programmable tokens design: https://developers.cardano.org/docs/developers/curriculum/native-tokens/programmable-tokens/
- ContractsLibrary (Event-triggered assets): https://github.com/input-output-hk/contracts-library

