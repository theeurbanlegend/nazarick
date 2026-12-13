# Backend integration (frontend)

How the web app talks to the JiraniPoints API, what it expects, and what still needs confirming before it runs against the real backend.

## Contract source

- **Agreed contract:** `docs/api/openapi.yaml` on the `origin/feat/backend` branch (commit `68ff86a`, "chain model returns to batched CIP-113 points tokens").
- The copy of `docs/api/openapi.yaml` on `frontend-implementation` **is out of date**: it has no `getTokenHolding` / `TokenHolding`. It will be replaced when `feat/backend` is merged; this branch doesn't merge backend code.
- The types in `api/types.ts` are hand-written from the feat/backend contract, with the same field names and enums. If the contract changes, update them there; nothing else in the app defines wire shapes.

## Switching between mock and real API

The app picks the `Api` implementation once, in `api/api-provider.tsx`, from two build-time variables (read only in `lib/env.ts`):

| Variable | Values | Default |
|---|---|---|
| `NEXT_PUBLIC_API_MODE` | `mock` or `http` | `mock` |
| `NEXT_PUBLIC_API_BASE_URL` | Base URL including `/api/v1` | `http://localhost:8081/api/v1` |

To use the real backend, create `frontend/.env.local` with:

```bash
NEXT_PUBLIC_API_MODE=http
NEXT_PUBLIC_API_BASE_URL=http://localhost:8081/api/v1   # or the deployed API
```

Then restart `npm run dev` (or rebuild: these values are inlined at build time). In `http` mode a failed request is shown as an error. It **never** falls back to mock data.

## What goes through the `Api` today

Components call the API only through `useApi()` (`api/api.ts`). Only `api/http-api.ts` performs HTTP.

| `Api` method | Endpoint | Auth | Used by |
|---|---|---|---|
| `register` / `login` / `me` | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` | Bearer (me) | Auth screens, session restore |
| `updateBusinessProfile` | `PUT /business/profile` | Bearer | Settings |
| `getMerchantOverview` | `GET /merchant/overview` | Bearer | Dashboard |
| `listCampaigns` | `GET /campaigns?status=` | Bearer | Dashboard |
| `listEvents` | `GET /loyalty/events` | Bearer | Dashboard |
| `lookupCustomer` | `GET /customers/lookup?code=` | Bearer | Redeem: polling while points confirm |
| `redeemReward` | `POST /loyalty/redeem` + `Idempotency-Key` | Bearer | Redeem dialog |
| `getTokenHolding` | `GET /customer/me/memberships/{membershipId}/holding` | `X-Customer-Token` | `/me/verify/:membershipId` |

There is no `getBalanceProof` (the `/proof` endpoint was removed from the contract), and no Merkle proof, checkpoint or receipt UI.

### Through `api/live-loyalty.ts` in `http` mode

The campaign, customer, counter and card screens call `lib/loyalty-service.ts` and `lib/merchant-store.ts`. In `mock` mode these read the in-browser store. In `http` mode they call the backend through `api/live-loyalty.ts`, which maps the contract's shapes onto the records the screens use:

| Screen | Endpoints |
|---|---|
| Campaign list, detail, create, edit, pause and resume | `GET /campaigns`, `POST /campaigns`, `PATCH /campaigns/{id}` |
| Customers, transactions, rewards, analytics, counter search | `GET /merchant/customers`, `GET /loyalty/events` (all pages) |
| Earn | `POST /loyalty/earn` + `Idempotency-Key` |
| Join page | `GET /public/campaigns/{joinCode}`, `POST /public/campaigns/{joinCode}/join` |
| Customer card | `GET /customer/me` with the token saved at join |

Limits in `http` mode, because the contract has no field or endpoint for them:

- the counter search matches a customer's name or code, not their phone number;
- a customer's card opens only on the device that joined (it holds the customer token), so the "open card" link on the merchant's customer profile shows "not found";
- campaign description, category, minimum purchase, welcome bonus and reward image are not stored;
- staff can record a visit only for a customer who has joined that campaign.

## Request rules

- **Merchant auth:** `Authorization: Bearer <token>` from login or register, kept in localStorage (`jp.session`). A 401 on session restore drops the token.
- **Customer auth:** `X-Customer-Token: <customerToken>`, kept in localStorage under `jp.customer.token`. The backend issues it in `JoinResponse.customerToken`. In mock mode the card page stores a stand-in token (`mock.customer.<code>`) when the card opens.
- **Idempotency-Key:** a new UUID per user action (`crypto.randomUUID()`). The same key is reused only to resend that action after a network error. After a server answer (including a 409), the next attempt uses a new key. The automatic retry after `POINTS_CONFIRMING` always sends a **new** key.
- **Errors:** every non-2xx becomes an `ApiError` with `code`, `message`, `status` and `details` from `{ error: { code, message, details } }`. A 404 without a body maps to `NOT_FOUND`, and a fetch failure to `NETWORK`. The UI branches on `code` and shows `message`.

## CORS (backend)

The dev frontend runs on `http://localhost:3001`. The API must allow:

- the origin `http://localhost:3001`, plus the deployed frontend origin;
- the methods `GET`, `POST`, `PUT` and `OPTIONS`;
- the request headers `Authorization`, `X-Customer-Token`, `Idempotency-Key`, `Content-Type` and `Accept`.

No cookies are used, so credentials aren't needed.

## Redemption and `POINTS_CONFIRMING`

Implemented in `lib/redeem-flow.ts`; the dialog lives in `components/dashboard/redeem/`.

- Redeem is enabled when `balance.total >= rewardThreshold`.
- **201:** the reward is redeemed. The event comes back `NOT_SUBMITTED` and is burned in the next batch. There's no polling after success.
- **409 `INSUFFICIENT_POINTS`:** shows the server's message. Nothing is retried.
- **409 `POINTS_CONFIRMING`** with `details { spendable, pending, required, retryAfterSeconds }`:
  - `retryAfterSeconds <= 180`: shows "Recording on Cardano…" and polls `lookupCustomer` every 5 s. When the membership's `balance.spendable >= rewardThreshold`, it redeems again with a new key. After 5 minutes it shows "Still recording, try again shortly". Closing the dialog stops polling.
  - `> 180`: no polling and no retry. It shows "These points will be on Cardano in about N hours (or minutes); redeem on the next visit."
- There is no express path: the frontend never asks the backend to send a batch early.

## Token holding (`TokenHolding`)

The `/me/verify/:membershipId` page (linked from the customer's card) shows:

- `quantity`, as points held on Cardano;
- `matchesLedger`, as "Matches your balance" (true) or "Updating: your latest points are still being recorded" (false);
- `utxoRef`, with a link to `explorerUrl` (when it is null, as on a local devnet, the link is replaced by a short note);
- `asOf`, as "Last checked";
- `policyId`, `assetName` and `positionAddress` under "Token details".

A **404** shows "Your points will appear on Cardano with the next batch." All other errors show a retry.

## Chain status

`ChainTx.status` is shown exactly as returned, through `ChainStatusBadge`: `NOT_SUBMITTED` "Queued", `PENDING` "Confirming", `CONFIRMED` "Confirmed", `FAILED` "Failed". Only `CONFIRMED` is ever shown as confirmed. The frontend never infers status from time and never invents a `txHash` or `explorerUrl`. Earn returns `NOT_SUBMITTED`. Balances use the contract's `spendable`, `pending` and `total`.

## Mock scenarios to verify against the real backend

The mock uses the Aura Cuts Barbershop demo (`demo@auracuts.co.ke`). Seeded data is rebuilt relative to the current time, so these scenarios are always available:

| # | Scenario | In the mock | Check on the real backend |
|---|---|---|---|
| 1 | Earn | Record visit for any customer, which returns `NOT_SUBMITTED` | Earn returns 201 with a `NOT_SUBMITTED` event |
| 2 | Points pending | Kevin Otieno's visit this morning; any new earn | `balance.pending` includes the queued earn |
| 3 | Points become spendable | Points earned in the app confirm about 60 s later (demo batch timing) | After the demo batch age (2 min), `spendable` rises |
| 4 | Redeem | David Kamau, with 100 confirmed points | 201; the event is `NOT_SUBMITTED` until its batch |
| 5a | Redeem waits briefly | Earn 3 visits for Brian Mwangi, then redeem: about 60 s, polls, then completes | 409 `POINTS_CONFIRMING` with `retryAfterSeconds <= 180` in demo config |
| 5b | Redeem waits hours | Wanjiru Kariuki (90 confirmed + 10 queued): "about 18 hours" | `retryAfterSeconds` with the production batch age (24 h) |
| 6 | Holding matches | David Kamau → Verify on Cardano | `matchesLedger: true` |
| 7 | Holding catching up | Sharon Atieno (batch confirmed moments ago) | `matchesLedger: false` right after a batch confirms, if the backend reads the chain separately |
| 8 | No holding yet | Amina Hassan (first visit still queued) | 404 before the membership's first batch confirms |
| 9 | Failed chain record | Linda Awuor's visit yesterday (`PROVIDER_UNAVAILABLE`) | `FAILED` events are never credited |

To open a customer's card in mock mode, go to `/rewards/cmp_demo_loyalty_club` and enter their card code (shown on the customer's profile in the dashboard) or phone number.

Mock holdings use the real preprod points policy ID, and their explorer link goes to that policy's public page. The position address and UTxO are placeholders.

## Needs confirmation from the backend team

1. **Customer token in http mode.** Join, and the customer card, still run on the mock store. Confirm that `POST /public/campaigns/{joinCode}/join` returns `customerToken`, and how long it's valid. The frontend then needs `joinCampaign` and `getCustomerLoyalty` on the `Api`.
2. **404 on holding.** Is an unknown or foreign `membershipId` also a 404, or a 403? The UI shows the "next batch" empty state for any 404.
3. **`matchesLedger: false`.** When can it happen in practice: chain-read lag after a confirmed batch, or also a real discrepancy? Should the UI ever say more than "Updating"?
4. **`explorerUrl`.** Does it point to the position address, the UTxO's transaction, or the token? The UI labels it "View on Cardano explorer".
5. **`retryAfterSeconds`.** Is it rounded up to whole seconds and always present on `POINTS_CONFIRMING`? If it's missing, the UI treats the wait as long (no auto-retry).
6. **`lookupCustomer` rate.** It's polled every 5 s for up to 5 minutes per open redeem dialog. Is that within rate limits (`RATE_LIMITED`)?
7. **Name and phone search** at the counter has no endpoint (`lookupCustomer` takes a code only).
8. **CORS** origins and headers as listed above.
