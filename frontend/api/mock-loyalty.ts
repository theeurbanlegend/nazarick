import { rewardProgress } from "@/lib/loyalty-derive";
import { balanceOf } from "./ledger";
import type { CampaignRecord, CustomerRecord, LoyaltySnapshot } from "./loyalty-model";
import {
  appendEvent,
  expectedConfirmAt,
  findCustomerByCode,
  idempotentReplay,
  loyaltySnapshot,
  membershipIdFor,
  rememberIdempotent,
  resolveMembership,
} from "./mock-store";
import {
  ApiError,
  type LoyaltyEvent,
  type LookupResult,
  type Membership,
  type PointsConfirmingDetails,
  type RedeemRequest,
  type RedeemResponse,
  type TokenHolding,
} from "./types";

/**
 * Mock-mode handlers for the counter and customer endpoints that the `Api`
 * exposes (lookupCustomer, redeemReward, getTokenHolding). They read and write
 * the shared mock store, so every screen shows the same figures. No
 * blockchain calls are made.
 */

export interface MockMerchant {
  businessId: string;
  userId: string;
}

/** Prefix of the customer token the mock hands out (the backend's is opaque). */
export const MOCK_CUSTOMER_TOKEN_PREFIX = "mock.customer.";

export const mockCustomerToken = (customerCode: string) => `${MOCK_CUSTOMER_TOKEN_PREFIX}${customerCode}`;

/** The platform's points token policy on preprod (cardano/off-chain/deployments/tokens.preprod.json). */
export const POINTS_POLICY_ID = "b9ae840e75f762e1b73b5ffc2b9d53644ef79098310ffd45a94be2e0";

/** How long after a batch confirms before the chain read reflects it (mock only). */
export const CHAIN_READ_LAG_MS = 120_000;

const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;

export function membershipFor(
  snapshot: LoyaltySnapshot,
  membershipId: string,
  campaign: CampaignRecord,
  customerId: string,
): Membership {
  const events = snapshot.events.filter((e) => e.membershipId === membershipId);
  const balance = balanceOf(events);
  const joined = snapshot.memberships.find((m) => m.id === membershipId)?.joinedAt;
  return {
    id: membershipId,
    campaignId: campaign.id,
    customerId,
    balance,
    progress: rewardProgress(balance.spendable, campaign.rewardThreshold),
    joinedAt: joined ?? events.at(-1)?.createdAt ?? new Date().toISOString(),
  };
}

export function lifecycleError(campaign: CampaignRecord): ApiError | null {
  if (campaign.lifecycle === "ACTIVE") return null;
  return new ApiError(
    "CAMPAIGN_PAUSED",
    campaign.lifecycle === "COMPLETED"
      ? `${campaign.name} has ended, so it can't take new points or redemptions.`
      : `${campaign.name} is paused. Resume it on the Campaigns page first.`,
    409,
  );
}

const notFound = (what: string) => new ApiError("NOT_FOUND", `We couldn't find that ${what}.`, 404);

function replay<T>(key: string, fingerprint: string): T | undefined {
  try {
    return idempotentReplay<T>(key, fingerprint);
  } catch {
    throw new ApiError("IDEMPOTENCY_CONFLICT", "This request was already sent with different details.", 409);
  }
}

// ---------------------------------------------------------------------------
// GET /customers/lookup?code=

function customerCreatedAt(snapshot: LoyaltySnapshot, customer: CustomerRecord): string {
  const times = [
    ...snapshot.events.filter((e) => e.customerId === customer.id).map((e) => e.createdAt),
    ...snapshot.memberships.filter((m) => m.customerId === customer.id).map((m) => m.joinedAt),
  ].sort();
  return times[0] ?? new Date(0).toISOString();
}

export function mockLookupCustomer(merchant: MockMerchant, code: string, now: number): LookupResult {
  const key = code.trim().replace(/^jiranipoints:customer:/i, "").toUpperCase();
  if (!key) throw new ApiError("VALIDATION_FAILED", "Enter a customer code.", 400);
  const snapshot = loyaltySnapshot(merchant.businessId, now);
  const customer = snapshot.customers.find((c) => c.customerCode === key);
  if (!customer) throw notFound("customer");
  const memberships = snapshot.campaigns.flatMap((campaign) => {
    const id = membershipIdFor(snapshot, campaign.id, customer.id);
    const isMember =
      snapshot.events.some((e) => e.membershipId === id) || snapshot.memberships.some((m) => m.id === id);
    if (!isMember) return [];
    return [
      {
        membership: membershipFor(snapshot, id, campaign, customer.id),
        campaign: {
          id: campaign.id,
          name: campaign.name,
          status: campaign.lifecycle === "ACTIVE" ? ("ACTIVE" as const) : ("PAUSED" as const),
          rewardThreshold: campaign.rewardThreshold,
          rewardDescription: campaign.reward.name,
        },
      },
    ];
  });
  return {
    customer: {
      id: customer.id,
      displayName: customer.name,
      customerCode: customer.customerCode,
      qrPayload: `jiranipoints:customer:${customer.customerCode}`,
      createdAt: customerCreatedAt(snapshot, customer),
    },
    memberships,
  };
}

// ---------------------------------------------------------------------------
// POST /loyalty/redeem (Idempotency-Key)

/** Seconds until the batch carrying these unconfirmed earns is expected to have confirmed. */
export function retryAfterSeconds(events: LoyaltyEvent[], now: number): number {
  const waiting = events.filter(
    (e) => e.pointsDelta > 0 && (e.chainTx.status === "NOT_SUBMITTED" || e.chainTx.status === "PENDING"),
  );
  const latest = Math.max(now, ...waiting.map(expectedConfirmAt));
  return Math.max(1, Math.ceil((latest - now) / 1000));
}

export function mockRedeemReward(
  merchant: MockMerchant,
  req: RedeemRequest,
  idempotencyKey: string,
  now: number,
): RedeemResponse {
  const fingerprint = JSON.stringify(["redeem", req]);
  const replayed = replay<RedeemResponse>(idempotencyKey, fingerprint);
  if (replayed) return replayed;

  const snapshot = loyaltySnapshot(merchant.businessId, now);
  const found = resolveMembership(snapshot, req.membershipId);
  if (!found) throw notFound("membership");
  const { campaign, customer, events } = found;
  const blocked = lifecycleError(campaign);
  if (blocked) throw blocked;

  const required = campaign.rewardThreshold;
  const { spendable, pending } = balanceOf(events);
  if (spendable < required) {
    if (spendable + pending >= required) {
      // Contract: nothing is deducted and nothing is sent early; the client
      // retries with a new key once `spendable` covers the threshold.
      const details: PointsConfirmingDetails = { spendable, pending, required, retryAfterSeconds: retryAfterSeconds(events, now) };
      throw new ApiError(
        "POINTS_CONFIRMING",
        `Some of ${customer.name}'s points are still being recorded on Cardano.`,
        409,
        { ...details },
      );
    }
    throw new ApiError(
      "INSUFFICIENT_POINTS",
      `${customer.name} needs ${required - Math.max(spendable, 0)} more points for ${campaign.reward.name}.`,
      409,
      { spendable, pending, required },
    );
  }

  const at = new Date(now).toISOString();
  const event: LoyaltyEvent = {
    id: newId("evt"),
    type: "REDEEM",
    membershipId: req.membershipId,
    campaignId: campaign.id,
    businessId: merchant.businessId,
    customerId: customer.id,
    customerDisplayName: customer.name,
    pointsDelta: -required,
    purchaseReference: campaign.reward.name,
    actorUserId: merchant.userId,
    createdAt: at,
    // Burned on-chain in the next batch. Recomputed by the store on every read.
    chainTx: {
      status: "NOT_SUBMITTED",
      network: "preprod",
      txHash: null,
      explorerUrl: null,
      submittedAt: null,
      confirmedAt: null,
      errorCode: null,
    },
  };
  appendEvent(event);

  const after = loyaltySnapshot(merchant.businessId, now);
  const response: RedeemResponse = {
    event: after.events.find((e) => e.id === event.id) ?? event,
    redemption: {
      id: newId("red"),
      membershipId: req.membershipId,
      campaignId: campaign.id,
      eventId: event.id,
      rewardDescriptionSnapshot: campaign.reward.name,
      redeemedBy: merchant.userId,
      redeemedAt: at,
    },
    membership: membershipFor(after, req.membershipId, campaign, customer.id),
  };
  rememberIdempotent(idempotencyKey, fingerprint, response);
  return response;
}

// ---------------------------------------------------------------------------
// GET /customer/me/memberships/{membershipId}/holding (X-Customer-Token)

/** Deterministic hex for placeholder on-chain references (mock only). */
function hexDigest(input: string, length: number): string {
  let out = "";
  let h = 0x811c9dc5;
  for (let round = 0; out.length < length; round++) {
    for (const ch of `${input}:${round}`) {
      h ^= ch.charCodeAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    out += h.toString(16).padStart(8, "0");
  }
  return out.slice(0, length);
}

const toHex = (text: string) => [...new TextEncoder().encode(text)].map((b) => b.toString(16).padStart(2, "0")).join("");

const BECH32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";

export function mockTokenHolding(customerToken: string, membershipId: string, now: number): TokenHolding {
  if (!customerToken.startsWith(MOCK_CUSTOMER_TOKEN_PREFIX)) {
    throw new ApiError("UNAUTHENTICATED", "Open your loyalty card again to continue.", 401);
  }
  const found = findCustomerByCode(customerToken.slice(MOCK_CUSTOMER_TOKEN_PREFIX.length), now);
  if (!found) throw new ApiError("UNAUTHENTICATED", "Open your loyalty card again to continue.", 401);
  const { customer, snapshot } = found;
  const membership = resolveMembership(snapshot, membershipId);
  if (!membership || membership.customer.id !== customer.id) throw notFound("membership");

  const confirmed = membership.events.filter((e) => e.chainTx.status === "CONFIRMED");
  // The membership's first batch hasn't confirmed: no position on-chain yet.
  if (confirmed.length === 0) throw notFound("position on Cardano");

  const confirmedBalance = confirmed.reduce((sum, e) => sum + e.pointsDelta, 0);
  const onChain = confirmed.filter((e) => e.chainTx.confirmedAt && now - Date.parse(e.chainTx.confirmedAt) >= CHAIN_READ_LAG_MS);
  const quantity = onChain.reduce((sum, e) => sum + e.pointsDelta, 0);
  const address = [...hexDigest(`addr:${membershipId}`, 53)].map((c) => BECH32[parseInt(c, 16) * 2]).join("");

  return {
    membershipId,
    network: "preprod",
    policyId: POINTS_POLICY_ID,
    assetName: toHex(membership.campaign.joinCode),
    quantity,
    membershipToken: true,
    positionAddress: `addr_test1z${address}`,
    utxoRef: `${hexDigest(`utxo:${membershipId}:${onChain.length}`, 64)}#0`,
    explorerUrl: `https://preprod.cardanoscan.io/tokenPolicy/${POINTS_POLICY_ID}`,
    confirmedBalance,
    matchesLedger: quantity === confirmedBalance,
    asOf: new Date(now).toISOString(),
  };
}
