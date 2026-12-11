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

Merchants create reward campaigns, customers join using a QR code, and eligible purchases earn points that can later be redeemed for merchant-defined rewards. Cardano provides a verifiable record of the loyalty issuance and redemption activity demonstrated in the MVP.

## Problem identified

Independent businesses such as barbershops, salons, cafés, restaurants, boutiques and car washes rely on repeat visits. Most lack affordable tools to run loyalty programmes or to understand whether those programmes are working.

- **Paper cards** are easy to lose or manipulate.
- **Larger loyalty platforms** can be costly or disconnected from local merchant workflows.

## Solution

A low-friction, merchant-funded loyalty tool:

- **Merchants** create a campaign with an earning rule and a reward threshold, and share a join QR code or link.
- **Customers** join by scanning the code (no Cardano wallet needed for the first interaction), see their points and progress, and present a QR code to earn or redeem.
- **Staff** identify the customer at checkout, record eligible purchases and redeem rewards. Points are calculated on the server, and each reward can be redeemed only once.
- **Cardano** holds a verifiable record of loyalty issuance and redemption events. The transaction status and hash are visible in the app.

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
| Chain cost | (anchoring transactions per month) × (fee per transaction in ADA) × (ADA price in KSh) |
| Customer deposits | (new customers per month) × (~1–1.5 ADA min-UTxO deposit each) × (ADA price in KSh). Capital locked rather than spent; recoverable on claim or close |
| Other variable cost | Hosting and Demeter provider share |
| **Margin** | Revenue − chain cost − other variable cost |

- **Keep chain cost low by batching:** earns are recorded in batches (sent when full, when the window of a few hours ends, or immediately when a redemption needs them), rather than one transaction per purchase. Chain cost then grows with the number of batches plus a small cost per action. Measured on devnet: one action alone costs ≈0.35–0.51 ADA. The extra cost per action inside a batch is still being measured; to keep chain costs under ~30% of a KSh 1,500 subscription for a shop with ~330 actions a month, it needs to be ≤ ~0.025 ADA. If it isn't, pricing carries the difference (a monthly stamp allowance per tier, a small fee above it).
- **Per-customer deposit:** each customer position locks ≈1.2 ADA as min-ADA (a deposit, not a fee). A membership token minted at join keeps the position alive after full redemption, so the deposit is never stranded; it doubles as a verifiable membership card.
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
| tappi | Digital services for merchants inside the M-PESA for Business app; targets 300,000 of its users | Loyalty-first; non-transferable merchant points enforced on-chain |
| NAWIRI | Loyalty platform for manufacturers (scratch-code coupons) | Built for independent shops, not brands |

**Why Cardano (the part competitors can't copy cheaply):**
1. **Rules nobody can quietly change:** merchants can't silently inflate or cancel points; customers can check their balance independently.
2. **Points outlive the app:** if a loyalty provider shuts down today, points vanish with its database. With JiraniPoints the record stays on Cardano.
3. **Enforced, not promised:** "non-transferable, merchant-specific points" is a rule the chain enforces (see [Cardano integration](#cardano-integration)), not a line in the terms of service.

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
  - The event is queued for the next Cardano preprod batch, and the UI shows "Queued for Cardano". The new points show as **pending** until a background job sees the batch confirmed; then they become spendable.
  - Retrying the same request doesn't award points twice (idempotency key).

**SUS-1.3:** *As a staff member, I want to redeem a reward for a customer who has reached the threshold, so that they get their reward exactly once.* (FR-07)

- **Acceptance criteria:**
  - The backend checks the **spendable (confirmed)** balance against the threshold before redeeming. If pending points would cover the gap, it sends them on-chain at once and the app completes the redemption automatically once they confirm.
  - The deduction takes effect immediately; the redemption is then anchored on-chain.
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
  - After an earn, new points appear as confirming and switch to confirmed without a page reload.

## Customer v2

*As a customer, I want to move my points into my own Cardano wallet, so that I hold them myself instead of the platform holding them for me.* (ID assigned when scheduled)

- **Acceptance criteria:**
  - From `/me`, the customer connects a CIP-30 wallet. A clear explainer says what changes: they hold the points; points stay usable only at the issuing merchant; there's no cash value.
  - The customer signs a short message with the wallet to prove they control it. The platform never sees or stores a seed phrase.
  - One merchant-authorised CIP-113 transfer moves all of that customer's points from the placeholder owner to the wallet's credential, and the UI shows the transaction status (submitted → confirmed).
  - After claiming, new earns mint directly to the customer's credential, and redemptions still burn them, under the same module rules.
  - Claiming is one-way per merchant programme. The customer's balance, history and rewards are unchanged by it.
  - If the claim transaction fails, the points stay under the placeholder and the customer can retry.
- **Contract impact (when scheduled):** new endpoints, e.g. `POST /customer/claim/challenge` and `POST /customer/claim`, plus a `custody` field (`PLATFORM` | `SELF`) on memberships. These are additive.

---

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
- [ ] After a successful earn, the new points show as confirming, then become spendable once the Cardano transaction confirms.
- [ ] A customer who meets the threshold can redeem a reward exactly once.
- [ ] The merchant dashboard shows customer count, points issued, rewards redeemed and recent activity.
- [ ] At least one relevant loyalty event is linked to a successful Cardano preprod transaction, and the UI shows its status and hash.
- [ ] Duplicate requests, insufficient points, paused campaigns and failed chain submissions are handled visibly and safely.

---

# Technical specifications

This section describes the architecture and the approach, tools and tech used to deliver the user stories.

## Technical architecture

- **Frontend:** a mobile-first, responsive web app (PWA-style, no native app). The primary merchant workflow must work comfortably on a phone.
- **Backend API:** owns all validation, points calculation, redemption checks and the chain signing/submission boundary. Signing keys and seed phrases are never exposed to the browser.
- **Database:** loyalty ledger and business data. Balance and event updates happen inside a database transaction.
- **Cardano:** loyalty events are recorded on preprod. Each chain transaction is persisted with a submitted (pending) → confirmed / failed lifecycle, updated by a background job, and retries are idempotent. Earned points become spendable only when confirmed (decision b, below).

**Engineering decision (recorded 11 Dec 2026): option (b). A confirmed chain transaction is required before earned points are spendable.**

Blockchain confirmation takes longer than a normal API response, so the product shows a pending state and never double-awards points on retry. The flow:

1. **Earn:** the backend validates the request, calculates the points, records the event and **queues it for the next on-chain batch** (`NOT_SUBMITTED`, no `txHash` yet). A batch is sent when it is full, when the batch window ends (`BATCH_WINDOW_MINUTES`), or straight away when a redemption needs that customer's queued points. Earns for the same membership in one batch merge into one on-chain action. Once sent, the batch's events are `PENDING` and share one `txHash`.
2. **Confirm:** a background job regularly asks the blockchain provider (Demeter, or any other, through a `BlockchainProvider` interface) for each pending transaction's status. Once it is seen at the required confirmation depth, the event becomes `CONFIRMED` and its points move from **pending** to **spendable**. After the retry limit, or if the chain rejects the transaction, it becomes `FAILED` and the points are never credited.
3. **Redeem:** checks the **spendable (confirmed)** balance only. The deduction takes effect immediately, so the reward can be handed over and the same points can't be redeemed twice. The redemption is sent on-chain straight away (not batched), with retries, and is never reversed. If confirmed points fall short but confirmed + pending points cover the reward, nothing is deducted: the backend sends that customer's queued batch at once and answers `POINTS_CONFIRMING`; the app waits for confirmation (about a minute) and redeems automatically.
4. **Frontend:** shows confirmed and pending points separately (e.g. "8 points · 2 on the way"). After an earn it shows "Queued for Cardano" → "Confirming" → "Confirmed ✓". Redeem is enabled whenever the total covers the reward; if some of those points are still pending, the counter shows "Recording on Cardano… about a minute" and completes on its own.

**Why batching:** with one transaction per purchase, chain fees (≈0.35–0.51 ADA each, measured on devnet) would exceed a Growth subscription several times over. Batching spreads the fixed cost of a transaction over many actions. The batch window and maximum batch size are environment settings (`BATCH_WINDOW_MINUTES`, `BATCH_MAX_ACTIONS`), so a live demo can use a window of a minute or two while production uses hours.

Balance fields in the API: `spendable` (confirmed earned − redeemed), `pending` (earned, not yet confirmed) and `total` (spendable + pending).

## Diagram

```mermaid
flowchart LR
    M[Merchant] -- "create campaign,<br/>share QR / link" --> API
    C[Customer] -- "scan QR,<br/>join (no wallet)" --> API
    S[Staff] -- "scan customer QR,<br/>earn / redeem" --> API
    API[Backend API<br/>validation, points rules,<br/>idempotency] -- "transactional writes" --> DB[(Database<br/>loyalty ledger)]
    API -- "submit event<br/>(no personal data)" --> CH[(Cardano preprod)]
    CH -- "pending / confirmed / failed" --> API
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
| LoyaltyEvent | id, membershipId, businessId, type (EARN / REDEEM / ADJUSTMENT), pointsDelta, purchaseReference, actorUserId, idempotencyKey, createdAt, status |
| ChainTransaction | id, loyaltyEventId, network, txHash, status (PENDING / CONFIRMED / FAILED), submittedAt, confirmedAt, errorCode |
| RewardRedemption | id, membershipId, campaignId, loyaltyEventId, rewardDescriptionSnapshot, status, redeemedBy, redeemedAt |

## API surface

**The source of truth is the contract [`docs/api/openapi.yaml`](api/openapi.yaml)** (24 operations, OpenAPI 3.1), with the build plan in [`docs/api/BUILDMAP.md`](api/BUILDMAP.md). Summary:

| Area | Endpoints |
|---|---|
| System | GET /health |
| Auth | POST /auth/register, POST /auth/login, GET /auth/me |
| Business | GET/PUT /business/profile |
| Campaigns | GET/POST /campaigns, GET/PATCH /campaigns/{campaignId} |
| Public join | GET /public/campaigns/{joinCode}, POST /public/campaigns/{joinCode}/join |
| Customer | GET /customer/me (customer token) |
| Counter | GET /customers/lookup?code=, POST /loyalty/earn, POST /loyalty/redeem |
| History | GET /loyalty/events, GET /loyalty/events/{eventId} |
| Dashboard | GET /merchant/overview, GET /merchant/customers |
| Admin | GET /admin/merchants, PATCH /admin/merchants/{merchantId}, GET /admin/chain-failures |
| Dev only | POST /dev/seed |

Changes from this PRD's first draft: customers join by **join code** rather than internal campaign ID; customers read their own data through `/customer/me` with a **customer token** rather than a guessable ID in the URL; added a public campaign page, customer lookup by code, session restore, customer and event lists, health, admin and seed endpoints. Earn, redeem and join require an `Idempotency-Key` header. Balances expose `total`, `pending` and `spendable`, so the ledger decision doesn't change the API shape. Batching added one error code, `POINTS_CONFIRMING`, for a redemption that has to wait for pending points.

## Cardano integration

**Chain model (decided 11 Dec 2026): CIP-113 programmable points.**

- **What:** each merchant's points are a CIP-113 programmable token. Its transfer logic allows only merchant-authorised **issue (mint on earn)** and **redeem (burn on redeem)**, with no customer-to-customer transfers, so "non-transferable, merchant-specific points" is enforced by the chain. CIP-113 went live on mainnet on 7 Oct 2026 and adds validation logic to every transfer, mint and burn.
- **How it uses ContractsLibrary (the "Tools" criterion):**
  - **Use:** the library's MeshJS `cip113/` helpers and its CIP-113 core deployment reference (`offchain/meshjs/e2e/src/cip113/deploy.ts`) to deploy the core (registry, Programmable Logic Base, protocol params) on preprod.
  - **Fork:** the Event-triggered assets contract's module structure (issuance, transfer and third-party withdraw-0 logic; registry node insertion; PLB custody) for our own `loyalty_points` module, written in Aiken with tests.
  - The README will say exactly what we used, forked and added.
- **Custody model (decided 11 Dec 2026): keyless placeholder owners ("rules-bound custody").**
  - **v1, customers without wallets:**
    - Each customer's points sit at the CIP-113 Programmable Logic Base under a **placeholder owner credential**: `blake2b_224(PLATFORM_OWNER_SALT ‖ customerId)`.
    - **Nobody holds a private key for it,** so neither the customer nor an attacker can move the tokens directly.
    - **All movements are merchant-authorised and limited by the module's rules:** **mint** on earn, **burn** on redeem, **transfer** to the customer's own wallet on claim (v2). The merchant can't move points anywhere else.
    - **Each customer's balance is individually verifiable on-chain.** No pooled wallet, no off-chain IOU.
    - **The only secret is the salt** (env or a key vault). Leaking it reveals which placeholder belongs to which customer ID, but moves nothing.
    - **No personal data on-chain;** the hash hides the customer ID.
  - **Not chosen:**
    - per-customer seed phrases (thousands of secrets; the platform has seen every seed; custody liability);
    - a single platform wallet with balances in the database (Binance-style: customers can't verify, and the "why Cardano" story collapses).
  - **v2, claim to self-custody:** see [Customer v2](#customer-v2). The customer connects a CIP-30 wallet, and one merchant-authorised CIP-113 transfer moves their points from the placeholder owner to their own credential. No seed phrase ever changes hands. After claiming, new earns go straight to their own credential. The tokens stay merchant-specific and non-transferable between customers, and redemption still burns them.
  - **Cost:** each customer's tokens need their own UTxO, carrying the minimum ADA deposit (about 1–1.5 ADA), paid by the platform. Keep one UTxO per customer per merchant, and include it in the unit economics.
- **Fallback if CIP-113 slips:** a merchant-scoped native token with our own minting validator (only the merchant's key can mint on earn or burn on redeem), with Aiken tests. Switching is one adapter change; the API doesn't change.
- **Either way:** the backend reaches the chain only through the `ChainAnchor` / `BlockchainProvider` interfaces, and the API is unchanged by this choice.

- Use Cardano preprod and test assets only for the hackathon demonstration.
- Agree the exact on-chain representation before implementation: for example, a merchant-specific native asset, or a contract-backed points ledger. Don't assume every reward event needs a separate token mint.
- Keep customer personal information off-chain. No names, phone numbers, emails or purchase details in transaction metadata.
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
| Smart contracts / off-chain | Aiken + MeshJS (cardano-init scaffold); ContractsLibrary Event-triggered assets / CIP-113 if chosen | Depends on the chain-model decision |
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
- **Key custody:** signing happens only in the backend; no keys or seed phrases in the browser. Customers have **no keys at all** in v1 (keyless placeholder owners), so there are no customer secrets to leak.
- **Placeholder salt:** `PLATFORM_OWNER_SALT` lives only in env or a key vault, never in code or logs. A leak would link placeholders to customer IDs but can't move tokens.
- **Module rules:** the CIP-113 module allows the merchant only to mint (earn), burn (redeem) and transfer to the customer's own credential (claim). Tests must show that every other movement is rejected.
- **Privacy:** no personal data on-chain; minimal customer data off-chain.
- **Chain failures:** failed submissions are visible and retried safely, never shown as confirmed.

---

# Key risks and mitigations

| Risk | Mitigation |
|---|---|
| Wallet friction | Customers join with no wallet and no keys (keyless placeholder owners); Cardano runs in the background; optional claim to their own wallet in v2. Explain it as "rules-bound custody" |
| Chain latency or failure | Show submitted/confirming/failed status; points spendable only once confirmed; the background job retries submission and status checks; idempotency prevents duplicate events. Keep the demo threshold low and the confirmation depth small, so points confirm within a minute on preprod |
| CIP-113 build complexity (core deployment, registry, PLB) | Deploy the core on preprod early (Sat morning) with the library's reference script; build the module against the fake adapters first; keep the native-token fallback ready behind the same interface |
| Provider lock-in or outage | All chain access goes through a `BlockchainProvider` interface (Demeter is one adapter); another provider can be swapped in by config |
| Reward abuse | Server-side calculations, staff permissions, event logs and redemption idempotency |
| Unclear token economics | Keep points non-transferable and merchant-specific in the MVP; avoid speculative token features |
| Merchant adoption | Keep setup short, make QR enrolment easy and validate the workflow with real small-business operators |
| **Hackathon fit** _(added)_ | The judged commit needs validators on preprod with their own tests, and the Tools criterion checks correct use of cardano-init and ContractsLibrary. An approach that only anchors events in transaction metadata would leave no validator to judge. The organisers' slide pairs "On-chain loyalty points" with the **Event-triggered assets** contract |

---

# Open decisions

- ~~Which Cardano implementation is simplest and safest for the chosen loyalty model?~~ **Decided 11 Dec: CIP-113 programmable points**, built with ContractsLibrary's CIP-113 helpers and a fork of its Event-triggered assets module structure (see [Cardano integration](#cardano-integration)).
- ~~Who holds points tokens for wallet-less customers?~~ **Decided 11 Dec: keyless placeholder owners with merchant-authorised, rule-bound actions; claim to self-custody in v2** (see [Cardano integration](#cardano-integration)).
- ~~Are loyalty points spendable immediately after the internal ledger commit, or only after chain confirmation?~~ **Decided 11 Dec: only after chain confirmation (option b).** See [Technical architecture](#technical-architecture).
- ~~Which customer identifier?~~ **Decided 11 Dec: email or phone,** required at join. The demo relies on **pre-seeded data** (`POST /dev/seed`) so it doesn't depend on live typing. The generated `customerCode` stays as the QR and counter lookup code.
- ~~One campaign per business, or multiple?~~ **Decided 11 Dec: multiple campaigns per business.** It's a proof of concept, so no plan limits on campaign count are enforced.

---

# Future versions

These are candidates drawn from the MVP's non-goals and pricing tiers. None is committed until the pilot validates it.

## Version 2

- Branding and basic analytics (Growth tier), and enforcing each tier's limits (e.g. campaign count, monthly activity). v1 allows multiple campaigns with no limits.
- Staff accounts with permissions; multiple locations; advanced reporting (Business tier).
- **Claim to self-custody:** customers connect a CIP-30 wallet and move their points from the keyless placeholder to their own credential in one merchant-authorised CIP-113 transfer (see [Customer v2](#customer-v2)).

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
