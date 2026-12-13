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
- **Cardano** holds the points themselves: each membership's points are a CIP-113 programmable token in its own on-chain position. Earns mint and redemptions burn, sent in batch transactions. Customers can see their token on Cardano, and each event links to its batch transaction.

## Market opportunity

- **Opportunity:** a low-friction, merchant-funded loyalty tool with a clear subscription model and a Cardano-backed audit trail.
- **Initial segment:** independent barbershops, salons, cafés, restaurants, boutiques and car washes in Kenya.
- **Market size:** Kenya has more than **7.4 million** micro, small and medium enterprises, which account for a large share of employment across retail, manufacturing, agriculture and services (The Standard).
- **Digital-ready merchants:** according to Mastercard's SME Confidence Index, **95%** of Kenyan SMEs now accept mobile payments (Citizen Digital).
- **Under-served:** in neighbouring Tanzania, a 2022 survey found only **18%** of SMEs had a formal customer loyalty programme (MIT Solve). It's an older figure from another country, used here as an indicator.
- **Loyalty pays:** a 5% rise in customer retention can lift profits by up to 95% (Bain & Company), and 72% of consumers say loyalty programmes make them more likely to spend with a brand (Deloitte, 2025).
- **Small shops miss out:** even in the US, 73.2% of small business owners run no formal loyalty programme, most often because they think their customer base is too small (SumUp survey of 617 US micro and small businesses, Nov 2025). In Kenya, the big chains run programmes (Naivas has 2M+ loyalty members); independent shops don't.
- **The trust gap:** when Nakumatt was liquidated, customers stood to lose about KSh 2 billion in loyalty points, which the retailer had booked as assets rather than money owed (People Daily). Uchumi and Tuskys cardholders were left with points that no longer count.
- **Ecosystem fit:** "On-chain loyalty points" is one of the dApps on the hackathon organisers' "Build where Cardano DeFi is short" list. It sits in the Incentives & Points category, which scored **28.8/100** in AlphaGrowth's Cardano DeFi audit, the weakest category on that list.

## Business model

Proposed pricing to test with merchants. These are **not validated market rates**.

| Tier | Price (approx.) | On-chain actions included per month (stamps + redemptions) | Members with on-chain positions | Campaigns | Other |
|---|---|---|---|---|---|
| Free | KSh 0 | 50 | 50 | 1 | 1 staff login |
| Growth | ~KSh 2,500/month | 300, then KSh 5 per extra action | 500 | 3 | Dashboard, CSV export, 3 staff logins |
| Business | ~KSh 6,500/month | 800, then KSh 5 per extra action | 2,000 | Unlimited | Multiple locations, staff roles, advanced reporting |

Prices rose from KSh 1,500 / 4,000 when the chain model moved to per-customer tokens (12 Dec): on-chain activity now costs per action, so plans meter it (see [Chain cost and the chain model](#chain-cost-and-the-chain-model)).

**In the MVP, tier limits (actions, members, campaigns) are not enforced.** The tiers are for the pitch and pricing validation.

**Validation:** test willingness to pay through short merchant interviews and a pilot with 3–5 businesses before treating pricing or demand as proven.

**Unit economics (to fill in with the day's rates for the pitch):**

| Line | Per paying merchant, per month |
|---|---|
| Revenue | Subscription: KSh 2,500 (Growth) or KSh 6,500 (Business), plus KSh 5 per action above the allowance |
| Chain cost | Actions × ≈KSh 2.1 (estimate: full batch transactions, see below) |
| Customer deposits | ≈1.44 ADA (≈KSh 45) locked per member position: working capital, not an expense |
| Other cost | Hosting and Demeter provider (assumed ≈KSh 9,750 a month for the platform; confirm quotes) |
| **Margin** | Revenue − chain cost − share of other cost |

- **Batch rule:** a batch transaction is sent when ~25–30 actions are waiting (a full transaction) or the oldest has waited 24 hours. Batches then stay nearly full at any platform size (every 6–24 hours with 5 shops, about hourly with 100).
- **Cost per action:** ≈0.50 ADA fixed per transaction ÷ ~30 actions + ≈0.05 ADA per action ≈ **0.067 ADA ≈ KSh 2.1** (estimate from devnet measurements; to be re-measured on the batch builder). This floor doesn't fall with scale, so plans meter actions and price each included action at ≥ KSh 8.3, keeping chain cost at ≤ ~25% of the price.
- **Per plan:** Free ≈ KSh 104 a month (acquisition cost); Growth ≈ KSh 625 (25% of KSh 2,500); Business ≈ KSh 1,670 (26% of KSh 6,500). Gross margin per paid plan ≈ 75%.
- **Deposits:** ≈KSh 45 per member position. A Growth shop at its 500-member cap ties up ≈KSh 22,500; positions for regulars only (from the 2nd or 3rd visit) and 12-month point expiry (which closes positions and returns deposits) would cut that to ≈KSh 9,000 (planned, not in the MVP).
- **ADA price:** chain cost per action moves with ADA (Growth's chain share would reach ~50% if ADA doubled). Overage pricing and allowances are reviewed monthly; a rolling ADA reserve absorbs short spikes.
- **Break-even:** ≈KSh 9,750 fixed ÷ (KSh 2,500 − 625) ≈ **6 paying Growth shops**, plus deposit capital.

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
| tappi | Digital services for merchants inside the M-PESA for Business app; targets 300,000 of its users | Loyalty-first; every customer's points are a token on Cardano |
| NAWIRI | Loyalty platform for manufacturers (scratch-code coupons) | Built for independent shops, not brands |

**Why Cardano (the part competitors can't copy cheaply):**
1. **Points are real tokens:** each customer's points live on a public ledger, not only in the shop's book, so they can't be quietly lost, changed or written off.
2. **Rules enforced by code on every action:** only the issuer key named in Settings can mint or burn; points can't move between customers; each position's change must match the mint or burn exactly.
3. **Customers can check for themselves:** each customer can see their token on Cardano, without trusting the shop or us.
4. **Neutral ground:** shops on the same street can share one points programme because the record lives somewhere none of them controls.
5. **Predictable cost:** Cardano fees are deterministic, so on-chain activity can be metered and priced like a utility.
6. **A way out (v2):** customers can move their position to their own wallet, so points outlive the app.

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
  - The event is queued for the next Cardano preprod batch, and the UI shows "Queued for Cardano". The new points show as **pending** until a background job sees the batch confirmed (the points minted); then they become spendable.
  - Retrying the same request doesn't award points twice (idempotency key).

**SUS-1.3:** *As a staff member, I want to redeem a reward for a customer who has reached the threshold, so that they get their reward exactly once.* (FR-07)

- **Acceptance criteria:**
  - The backend checks the **spendable (confirmed)** balance against the threshold before redeeming. If pending points would cover the gap, the app explains that they're still being recorded on Cardano and when to try again; nothing is sent early.
  - The deduction takes effect immediately; the points are burned on-chain in the next batch.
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
  - A "Verify on Cardano" view shows the customer's points token: the quantity held on-chain, the token's policy and asset name, the position, and an explorer link.
  - It shows whether the on-chain quantity matches the customer's confirmed balance.
  - Points still pending are clearly marked as not yet on Cardano.

## Customer v2

*As a customer, I want to move my points into my own Cardano wallet, so that I hold them myself instead of the platform holding them for me.* (ID assigned when scheduled)

- **Acceptance criteria:**
  - From `/me`, the customer connects a CIP-30 wallet. A clear explainer says what changes: they hold the points as CIP-113 tokens; points stay usable only at the issuing merchant; there's no cash value.
  - The customer signs a short message with the wallet to prove they control it. The platform never sees or stores a seed phrase.
  - Requesting a claim **locks** that position against further in-store activity until the claim settles.
  - A claim moves the position from its keyless placeholder owner to the customer's own credential, in a merchant-authorised CIP-113 transfer that the module allows only with the new owner's signature.
  - After claiming, the customer redeems by burning tokens from their own wallet, under the same merchant rules.
  - If the claim transaction fails, the position stays with the platform, unlocked, and the customer can retry.
- **Contract impact (when scheduled):** new endpoints, e.g. `POST /customer/claim/challenge` and `POST /customer/claim`, plus a `custody` field (`PLATFORM` | `SELF`) on memberships. These are additive.
- **Related v2 work:** on-chain positions only for regulars (from the 2nd or 3rd visit); point expiry after 12 months of inactivity, closing positions and returning deposits; enforcing plan allowances.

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
- [ ] After a successful earn, the new points show as pending, then become spendable once their batch confirms on Cardano.
- [ ] A customer who meets the threshold can redeem a reward exactly once.
- [ ] The merchant dashboard shows customer count, points issued, rewards redeemed and recent activity.
- [ ] Loyalty events are linked to a confirmed batch transaction on Cardano preprod, and the UI shows its status and hash.
- [ ] A customer can see their points token on Cardano ("Verify on Cardano"), matching their confirmed balance.
- [ ] The module's tests show that a mint or burn not signed by the issuer, points moved between customers, a position change that doesn't match the mint, and a burned membership token are all rejected.
- [ ] Duplicate requests, insufficient points, paused campaigns and failed chain submissions are handled visibly and safely.

---

# Technical specifications

This section describes the architecture and the approach, tools and tech used to deliver the user stories.

## Technical architecture

- **Frontend:** a mobile-first, responsive web app (PWA-style, no native app). The primary merchant workflow must work comfortably on a phone.
- **Backend API:** owns all validation, points calculation, redemption checks and the chain signing/submission boundary. Signing keys and seed phrases are never exposed to the browser.
- **Database:** loyalty ledger and business data. Balance and event updates happen inside a database transaction.
- **Cardano:** points are CIP-113 tokens on preprod, minted and burned in batch transactions (see [Chain cost and the chain model](#chain-cost-and-the-chain-model)). Each batch is persisted with a submitted (pending) → confirmed lifecycle, updated by a background job, and retries are idempotent. Earned points become spendable only when their batch is confirmed (decision b, below).

**Engineering decision (recorded 11 Dec 2026): option (b). A confirmed chain transaction is required before earned points are spendable.**

Blockchain confirmation takes longer than a normal API response, so the product shows a pending state and never double-awards points on retry. The flow:

1. **Earn:** the backend validates the request, calculates the points, records the event and **queues it for the next batch** (`NOT_SUBMITTED`, no `txHash` yet). A batch is sent when enough actions are waiting to fill a transaction, or when the oldest has waited the maximum age (24 hours by default). Once sent, its events are `PENDING` and share its `txHash`.
2. **Confirm:** a background job regularly asks the blockchain provider (Demeter, or any other, through a `BlockchainProvider` interface) for the pending batch's status. Once it is seen at the required confirmation depth, its events become `CONFIRMED` and their points move from **pending** to **spendable**. If a batch fails, its events are queued again; points are never lost to a chain failure.
3. **Redeem:** checks the **spendable (confirmed)** balance only. The deduction takes effect immediately, so the reward can be handed over and the same points can't be redeemed twice; the points are burned in the next batch, and the redemption is never reversed. If confirmed points fall short but confirmed + pending points cover the reward, nothing is deducted and the API answers `POINTS_CONFIRMING` with an estimate of when to try again. There is no express path.
4. **Frontend:** shows confirmed and pending points separately (e.g. "8 points · 2 on the way"). After an earn it shows "Queued for Cardano"; events show "Confirming" → "Confirmed ✓" as their batch lands. Typical customers redeem on a later visit, after their points have confirmed.
5. **Promise:** points are on Cardano within **24 hours**, usually much sooner as batches fill. A live demo uses a maximum age of 2 minutes.

Balance fields in the API: `spendable` (confirmed earned − redeemed), `pending` (earned, not yet confirmed) and `total` (spendable + pending).

## Chain cost and the chain model

**History.** On 11 Dec the per-customer token design was measured on a devnet and replaced by hourly ledger checkpoints, because its cost grew with every stamp and member (≈0.05–0.07 ADA per stamp in full batches, ≈1.44 ADA locked per member). On **12 Dec (22:17)** we reversed that decision and returned to per-customer tokens. The checkpoint version is archived on the branch `archive/ledger-checkpoints`.

**Why tokens after all:** every customer's points are a real token, and the chain enforces the rules on every action (only the issuer can mint or burn; points can't move between customers). Checkpoints only make the record tamper-evident. We chose per-action enforcement and handle the cost in the business model instead of the architecture.

**How the cost is contained:**
- **Batches by fill or age:** a batch transaction goes out when ~25–30 actions are waiting or the oldest is 24 hours old, so batches stay nearly full at any platform size. There's no express path.
- **Cost per action ≈ KSh 2.1** (≈0.067 ADA: ≈0.50 ADA per transaction ÷ ~30 actions + ≈0.05 ADA per action; estimate to be re-measured on the batch builder).
- **Plans meter on-chain actions** (see [Business model](#business-model)), keeping chain cost at ≤ ~25% of each plan's price.
- **Deposits** (≈KSh 45 per member position) are working capital; planned v2 levers (positions for regulars only, 12-month expiry) reduce them.

**Trade-offs accepted:** higher prices than the checkpoint design allowed (Growth KSh 2,500 vs 1,500), metered plans, deposit capital, exposure to the ADA price per action, and up to 24 hours before new points are on Cardano.

## Diagram

```mermaid
flowchart LR
    M[Merchant] -- "create campaign,<br/>share QR / link" --> API
    C[Customer] -- "scan QR,<br/>join (no wallet)" --> API
    S[Staff] -- "scan customer QR,<br/>earn / redeem" --> API
    API[Backend API<br/>validation, points rules,<br/>idempotency] -- "transactional writes" --> DB[(Database<br/>loyalty ledger)]
    API -- "batch transaction:<br/>mint / burn points tokens<br/>(no personal data)" --> CH[(Cardano preprod<br/>CIP-113 positions)]
    CH -- "pending / confirmed" --> API
    C -- "verify: my token<br/>on the explorer" --> CH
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
| LoyaltyEvent | id, membershipId, businessId, type (EARN / REDEEM / ADJUSTMENT), pointsDelta, purchaseReference, actorUserId, idempotencyKey, createdAt, status, batchId |
| Batch | id, network, actionCount, txHash, status (NOT_SUBMITTED / PENDING / CONFIRMED / FAILED), submitAttempts, submittedAt, confirmedAt, errorCode |
| Position | id, membershipId, ownerCredential (salted hash), assetName, utxoRef, quantity (last confirmed), createdAt |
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
| Customer | GET /customer/me, GET /customer/me/memberships/{membershipId}/holding (customer token) |
| Counter | GET /customers/lookup?code=, POST /loyalty/earn, POST /loyalty/redeem |
| History | GET /loyalty/events, GET /loyalty/events/{eventId} |
| Dashboard | GET /merchant/overview, GET /merchant/customers |
| Admin | GET /admin/merchants, PATCH /admin/merchants/{merchantId}, GET /admin/chain-failures |
| Dev only | POST /dev/seed |

Changes from this PRD's first draft: customers join by **join code** rather than internal campaign ID; customers read their own data through `/customer/me` with a **customer token** rather than a guessable ID in the URL; added a public campaign page, customer lookup by code, session restore, customer and event lists, health, admin and seed endpoints. Earn, redeem and join require an `Idempotency-Key` header. Balances expose `total`, `pending` and `spendable`, so the ledger decision doesn't change the API shape. Batching added one error code, `POINTS_CONFIRMING` (a redemption that has to wait for pending points), and one endpoint, `getTokenHolding` ("Verify on Cardano").

## Cardano integration

**Chain model (decided 12 Dec 2026, 22:17): per-customer CIP-113 points tokens, minted and burned in batch transactions.** Replaces the ledger checkpoints of 11 Dec; see [Chain cost and the chain model](#chain-cost-and-the-chain-model).

- **Token:** one platform points policy (CIP-113 programmable token); asset name = the campaign's tag; quantity = points.
- **Positions:** one per (customer, campaign), held at the CIP-113 programmable-logic address under a **keyless placeholder owner**, `blake2b_224(PLATFORM_OWNER_SALT ‖ customerId)`. Nobody holds a key for it; no customer keys or seed phrases are generated or stored.
- **Membership token:** minted once into the position at join and never burned, so a fully redeemed position stays alive (no stranded deposit) and doubles as a verifiable membership card.
- **Module rules (Aiken, with tests):** only the issuer key read from the **ContractsLibrary Settings** UTxO can mint or burn; points can't move between customers; within a batch, each position's change must exactly match its mint or burn, and the net mint must equal the sum of the positions' changes; the membership token can't be burned or minted twice.
- **Batches:** up to ~30 positions per transaction, one action per position; sent when full or when the oldest action reaches the maximum age.
- **How it uses ContractsLibrary (the "Tools" criterion):** the library's `cip113/` MeshJS helpers for the CIP-113 core and our module, and **Settings** for the rotatable issuer key. The README says exactly what we used and added.
- **Trust boundary:** the platform's issuer key authorises every mint and burn, so customers rely on the platform to award points honestly. But every customer's points are a public token, the rules on moving them are enforced on-chain, and nothing can be rewritten unseen. The v2 claim moves a position to the customer's own wallet.
- **Not chosen:**
  - ledger checkpoints (built, deployed and measured; archived on `archive/ledger-checkpoints`): cheaper, but the chain only seals the record rather than enforcing each action;
  - per-customer seed phrases;
  - a database with no public record;
  - Hydra (operationally heavy for a pilot).
- **Either way:** the backend reaches the chain only through the `ChainAnchor` / `BlockchainProvider` interfaces.

- Use Cardano preprod and test assets only for the hackathon demonstration.
- Keep customer personal information off-chain. Position owners are salted hashes of internal IDs. No names, phone numbers, emails or purchase details anywhere on-chain.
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
| Smart contracts / off-chain | Aiken + MeshJS (cardano-init scaffold); ContractsLibrary `cip113/` helpers and Settings | CIP-113 points module with batch transactions |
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
- **Module rules:** issuer-only mint and burn; no movement between customers; per-position changes must match the mint or burn (no double satisfaction across positions in a batch); membership token minted once, never burned. Negative tests cover each rule.
- **Issuer key:** held only by the backend signer; its hash lives in the Settings UTxO so it can be rotated.
- **Placeholder salt:** `PLATFORM_OWNER_SALT` lives only in env or a key vault, never in code or logs. A leak would link positions to customer IDs but can't move tokens.
- **Privacy:** no personal data on-chain; minimal customer data off-chain.
- **Chain failures:** failed submissions are visible and retried safely, never shown as confirmed.

---

# Key risks and mitigations

| Risk | Mitigation |
|---|---|
| Wallet friction | Customers join with no wallet and no keys; Cardano runs in the background; balances are verifiable without a wallet; optional claim to their own wallet in v2 |
| Chain latency or failure | Show submitted/confirming/failed status; points spendable only once confirmed; the background job retries submission and status checks; idempotency prevents duplicate events. Up to 24 hours in production (batches by fill or age); the demo runs with a 2-minute maximum age and a low threshold, so points confirm within minutes on preprod |
| Chain cost grows with usage | Batches kept full (fill-or-age rule); plans meter on-chain actions and price each at ≥ 4× its cost (see [Business model](#business-model)) |
| Deposit capital | ≈KSh 45 per member position; member caps per plan; v2: positions for regulars only and 12-month expiry |
| Operator trust | Every point is a public token with on-chain movement rules; the issuer's role is stated plainly; self-custody claim in v2 |
| ADA price swings | Rolling ADA reserve; repricing on sustained rises; deterministic fees make the budget predictable |
| Provider lock-in or outage | All chain access goes through a `BlockchainProvider` interface (Demeter is one adapter); another provider can be swapped in by config |
| Reward abuse | Server-side calculations, staff permissions, event logs and redemption idempotency |
| Unclear token economics | Keep points non-transferable and merchant-specific in the MVP; avoid speculative token features |
| Merchant adoption | Keep setup short, make QR enrolment easy and validate the workflow with real small-business operators |
| **Hackathon fit** _(added)_ | The judged commit needs validators on preprod with their own tests, and the Tools criterion checks correct use of cardano-init and ContractsLibrary. Our own CIP-113 module (Aiken, with tests) enforces every mint and burn, using ContractsLibrary's `cip113/` helpers and Settings |

---

# Open decisions

- ~~Which Cardano implementation is simplest and safest for the chosen loyalty model?~~ **Decided 12 Dec (22:17): per-customer CIP-113 tokens in batch transactions**, reversing the 11 Dec move to ledger checkpoints (see [Chain cost and the chain model](#chain-cost-and-the-chain-model)).
- ~~Who holds points for wallet-less customers?~~ **Decided: keyless placeholder owners under issuer-authorised, rule-bound actions; self-custody claim in v2.**
- ~~Maximum confirmation delay?~~ **Decided 12 Dec: up to 24 hours** (batches by fill or age; 2 minutes for the live demo).
- ~~Express redemptions?~~ **Decided 12 Dec: none.** A reward that needs pending points waits for the batch.
- ~~Plan limits?~~ **Decided 12 Dec: allowances in the business model (pitch and pricing), not enforced in the MVP.**
- ~~Are loyalty points spendable immediately after the internal ledger commit, or only after chain confirmation?~~ **Decided 11 Dec: only after chain confirmation (option b).** See [Technical architecture](#technical-architecture).
- ~~Which customer identifier?~~ **Decided 11 Dec: email or phone,** required at join. The demo relies on **pre-seeded data** (`POST /dev/seed`) so it doesn't depend on live typing. The generated `customerCode` stays as the QR and counter lookup code.
- ~~One campaign per business, or multiple?~~ **Decided 11 Dec: multiple campaigns per business.** It's a proof of concept, so no plan limits on campaign count are enforced.

---

# Future versions

These are candidates drawn from the MVP's non-goals and pricing tiers. None is committed until the pilot validates it.

## Version 2

- Branding and basic analytics (Growth tier), and enforcing each tier's limits (on-chain actions, members, campaigns). v1 enforces none.
- Staff accounts with permissions; multiple locations; advanced reporting (Business tier).
- **Claim to self-custody:** customers connect a CIP-30 wallet and move their position to their own credential (see [Customer v2](#customer-v2)).
- **Cost levers:** on-chain positions only for regulars; 12-month expiry returning deposits; enforced plan allowances.
- **Shared points across neighbouring shops** (coalition programmes).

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


