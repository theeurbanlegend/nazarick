import { balanceOf } from "@/api/ledger";
import type {
  CampaignRecord,
  CustomerRecord,
  EarnRequest,
  EarnResponse,
  JoinRequest,
  LoyaltySnapshot,
  Membership,
  RedeemRequest,
  RedeemResponse,
} from "@/api/loyalty-model";
import { mockPublicBusiness } from "@/api/mock-api";
import {
  appendEvent,
  findCampaignPublic,
  FLUSH_CONFIRM_MS,
  flushMembership,
  idempotentReplay,
  insertCustomer,
  insertMembership,
  loyaltySnapshot,
  membershipIdFor,
  rememberIdempotent,
  resolveMembership,
  uniqueCustomerCode,
} from "@/api/mock-store";
import { ApiError, type Business, type LoyaltyEvent } from "@/api/types";
import { deriveCampaignViews, deriveCustomerViews, rewardProgress, type CustomerView } from "./loyalty-derive";
import { deriveAnalytics, deriveRewards, type Analytics, type RewardView } from "./loyalty-reports";
import { calculateEarn } from "./loyalty-rules";
import { notFound, settle } from "./merchant-store";
import { toE164Kenya } from "./validation";

/**
 * Counter workflows, reports and the customer pages: the integration seam for
 * the backend. Each function mirrors one endpoint in docs/api/openapi.yaml
 * (named in its comment) and returns the contract's shapes, so swapping the
 * mock for the HTTP client changes only this file.
 *
 * Mock mode: data comes from the shared store (api/mock-store.ts), with the
 * same latency and `jp.mock.fail` flag as the mock API. No blockchain calls
 * are made; chain statuses are simulated and no transaction hash is invented.
 */

interface MerchantContext {
  businessId: string;
  userId: string;
}

const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;

function membershipFor(snapshot: LoyaltySnapshot, membershipId: string, campaign: CampaignRecord, customerId: string): Membership {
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

function lifecycleError(campaign: CampaignRecord): ApiError | null {
  if (campaign.lifecycle === "ACTIVE") return null;
  return new ApiError(
    "CAMPAIGN_PAUSED",
    campaign.lifecycle === "COMPLETED"
      ? `${campaign.name} has ended, so it can't take new points or redemptions.`
      : `${campaign.name} is paused. Resume it on the Campaigns page first.`,
    409,
  );
}

function replay<T>(key: string, fingerprint: string): T | undefined {
  try {
    return idempotentReplay<T>(key, fingerprint);
  } catch {
    throw new ApiError("IDEMPOTENCY_CONFLICT", "This request was already sent with different details.", 409);
  }
}

// ---------------------------------------------------------------------------
// Staff lookup — GET /customers/lookup?code= (plus name/phone search, mock only)

export interface CustomerMatch {
  view: CustomerView;
}

/**
 * Finds customers by customer code (as on their card or QR), phone number or
 * name. The contract's lookup takes a code; name and phone search will need a
 * `GET /merchant/customers?q=` call on the backend.
 */
export function searchCustomers(merchant: MerchantContext, query: string): Promise<CustomerView[]> {
  return settle(() => {
    const now = Date.now();
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const digits = q.replace(/\D/g, "");
    const code = q.replace(/^jiranipoints:customer:/, "").toUpperCase();
    return deriveCustomerViews(loyaltySnapshot(merchant.businessId, now), now)
      .filter(({ customer: c }) => {
        if (c.customerCode === code) return true;
        if (c.name.toLowerCase().includes(q)) return true;
        if (c.email?.toLowerCase().includes(q)) return true;
        if (digits.length >= 3 && c.phone) {
          const local = c.phone.replace(/^\+254/, "0");
          return c.phone.replace(/\D/g, "").includes(digits) || local.includes(digits);
        }
        return false;
      })
      .sort((a, b) => Number(b.customer.customerCode === code) - Number(a.customer.customerCode === code))
      .slice(0, 8);
  });
}

/** One customer with the campaigns staff can use at the counter. */
export interface CounterCustomer {
  view: CustomerView;
  campaigns: CampaignRecord[];
  now: number;
}

export function fetchCounterCustomer(merchant: MerchantContext, customerId: string): Promise<CounterCustomer> {
  return settle(() => {
    const now = Date.now();
    const snapshot = loyaltySnapshot(merchant.businessId, now);
    const view = deriveCustomerViews(snapshot, now).find((v) => v.customer.id === customerId);
    if (!view) throw notFound("customer");
    return { view, campaigns: snapshot.campaigns, now };
  });
}

/** The id to send as `membershipId` for this customer in this campaign (a first earn enrols them). */
export function membershipIdForCustomer(merchant: MerchantContext, campaignId: string, customerId: string): string {
  return membershipIdFor(loyaltySnapshot(merchant.businessId, Date.now()), campaignId, customerId);
}

// ---------------------------------------------------------------------------
// POST /loyalty/earn (Idempotency-Key)

export function earnPoints(merchant: MerchantContext, req: EarnRequest, idempotencyKey: string): Promise<EarnResponse> {
  return settle(() => {
    const fingerprint = JSON.stringify(["earn", req]);
    const replayed = replay<EarnResponse>(idempotencyKey, fingerprint);
    if (replayed) return replayed;

    const now = Date.now();
    const snapshot = loyaltySnapshot(merchant.businessId, now);
    const found = resolveMembership(snapshot, req.membershipId);
    if (!found) throw notFound("membership");
    const { campaign, customer } = found;
    const blocked = lifecycleError(campaign);
    if (blocked) throw blocked;

    const calc = calculateEarn(campaign.rules, req.purchaseAmountKes ?? null);
    if (calc.error) throw new ApiError("VALIDATION_FAILED", calc.error, 400);

    const isNewMember = found.events.length === 0 && !snapshot.memberships.some((m) => m.id === req.membershipId);
    const base = {
      membershipId: req.membershipId,
      campaignId: campaign.id,
      businessId: merchant.businessId,
      customerId: customer.id,
      customerDisplayName: customer.name,
      actorUserId: merchant.userId,
      // Recomputed by the store on every read (simulated lifecycle).
      chainTx: {
        status: "NOT_SUBMITTED" as const,
        network: "preprod" as const,
        txHash: null,
        explorerUrl: null,
        submittedAt: null,
        confirmedAt: null,
        errorCode: null,
      },
    };
    if (isNewMember && campaign.rules.welcomeBonus) {
      appendEvent({
        ...base,
        id: newId("evt"),
        type: "ADJUSTMENT",
        pointsDelta: campaign.rules.welcomeBonus,
        purchaseReference: "Welcome bonus",
        createdAt: new Date(now - 1000).toISOString(),
      });
    }
    const event: LoyaltyEvent = {
      ...base,
      id: newId("evt"),
      type: "EARN",
      pointsDelta: calc.points,
      purchaseReference: req.purchaseReference?.trim() || null,
      createdAt: new Date(now).toISOString(),
    };
    appendEvent(event);

    const after = loyaltySnapshot(merchant.businessId, now);
    const response: EarnResponse = {
      event: after.events.find((e) => e.id === event.id) ?? event,
      membership: membershipFor(after, req.membershipId, campaign, customer.id),
    };
    rememberIdempotent(idempotencyKey, fingerprint, response);
    return response;
  });
}

// ---------------------------------------------------------------------------
// POST /loyalty/redeem (Idempotency-Key)

export function redeemReward(
  merchant: MerchantContext,
  req: RedeemRequest,
  idempotencyKey: string,
): Promise<RedeemResponse> {
  return settle(() => {
    const fingerprint = JSON.stringify(["redeem", req]);
    const replayed = replay<RedeemResponse>(idempotencyKey, fingerprint);
    if (replayed) return replayed;

    const now = Date.now();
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
        // Contract: send this customer's queued earns now and ask the client to retry.
        flushMembership(req.membershipId, now);
        const retryAfterSeconds = Math.ceil(FLUSH_CONFIRM_MS / 1000);
        throw new ApiError(
          "POINTS_CONFIRMING",
          `Some of ${customer.name}'s points are still confirming on Cardano. This takes about ${retryAfterSeconds} seconds.`,
          409,
          { spendable, pending, required, retryAfterSeconds },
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
      chainTx: {
        status: "PENDING",
        network: "preprod",
        txHash: null,
        explorerUrl: null,
        submittedAt: at,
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
  });
}

// ---------------------------------------------------------------------------
// GET /loyalty/events (all pages), GET /loyalty/events/{eventId}

export interface TransactionsData {
  events: LoyaltyEvent[];
  campaigns: CampaignRecord[];
  customers: CustomerRecord[];
  now: number;
}

export function fetchTransactions(merchant: MerchantContext): Promise<TransactionsData> {
  return settle(() => {
    const now = Date.now();
    const { events, campaigns, customers } = loyaltySnapshot(merchant.businessId, now);
    return { events, campaigns, customers, now };
  });
}

// ---------------------------------------------------------------------------
// Rewards and analytics (derived client-side until the backend adds report endpoints)

export function fetchRewards(merchant: MerchantContext): Promise<{ rewards: RewardView[]; now: number }> {
  return settle(() => {
    const now = Date.now();
    return { rewards: deriveRewards(loyaltySnapshot(merchant.businessId, now), now), now };
  });
}

export function fetchAnalytics(merchant: MerchantContext): Promise<Analytics & { now: number }> {
  return settle(() => {
    const now = Date.now();
    return { ...deriveAnalytics(loyaltySnapshot(merchant.businessId, now), now), now };
  });
}

// ---------------------------------------------------------------------------
// Customer pages — GET /public/campaigns/{joinCode}, POST /public/campaigns/{joinCode}/join,
// GET /customer/me (the backend identifies the customer by the token from joining)

export interface PublicCampaign {
  campaign: CampaignRecord;
  business: Pick<Business, "name" | "category" | "location" | "logoUrl"> | null;
  memberCount: number;
}

function publicCampaign(idOrCode: string, now: number): PublicCampaign & { snapshot: LoyaltySnapshot } {
  const found = findCampaignPublic(idOrCode, now);
  if (!found) throw notFound("campaign");
  const business = mockPublicBusiness(found.campaign.businessId);
  const view = deriveCampaignViews(found.snapshot).find((v) => v.campaign.id === found.campaign.id);
  return {
    campaign: found.campaign,
    business: business && { name: business.name, category: business.category, location: business.location, logoUrl: business.logoUrl },
    memberCount: view?.stats.members ?? 0,
    snapshot: found.snapshot,
  };
}

export function fetchPublicCampaign(idOrCode: string): Promise<PublicCampaign> {
  return settle(() => {
    const { snapshot: _snapshot, ...rest } = publicCampaign(idOrCode, Date.now());
    void _snapshot;
    return rest;
  });
}

export interface PortalData extends PublicCampaign {
  customer: Pick<CustomerRecord, "id" | "name" | "customerCode">;
  membership: Membership;
  /** This membership's events, newest first. */
  events: LoyaltyEvent[];
  now: number;
}

/**
 * The customer's card for one campaign. `identifier` is the customer code
 * (or, in mock mode only, their phone number).
 */
export function fetchPortal(campaignId: string, identifier: string): Promise<PortalData> {
  return settle(() => {
    const now = Date.now();
    const { snapshot, ...pub } = publicCampaign(campaignId, now);
    const id = identifier.trim();
    const code = id.replace(/^jiranipoints:customer:/i, "").toUpperCase();
    const phone = /\d{6,}/.test(id.replace(/\D/g, "")) ? toE164Kenya(id) : null;
    const customer = snapshot.customers.find((c) => c.customerCode === code || (phone !== null && c.phone === phone));
    if (!customer) throw notFound("loyalty card");
    const membershipId = membershipIdFor(snapshot, pub.campaign.id, customer.id);
    const isMember =
      snapshot.events.some((e) => e.membershipId === membershipId) ||
      snapshot.memberships.some((m) => m.id === membershipId);
    if (!isMember) throw notFound("loyalty card");
    return {
      ...pub,
      customer: { id: customer.id, name: customer.name, customerCode: customer.customerCode },
      membership: membershipFor(snapshot, membershipId, pub.campaign, customer.id),
      events: snapshot.events.filter((e) => e.membershipId === membershipId),
      now,
    };
  });
}

export interface JoinResult {
  campaignId: string;
  customerCode: string;
  /** False when this contact had already joined. */
  created: boolean;
}

export function joinCampaign(joinCode: string, req: JoinRequest): Promise<JoinResult> {
  return settle(() => {
    const now = Date.now();
    const { snapshot, campaign } = publicCampaign(joinCode, now);
    if (campaign.lifecycle !== "ACTIVE") {
      throw new ApiError("CAMPAIGN_PAUSED", "This campaign isn't taking new members right now.", 409);
    }
    const contact = req.contact.type === "PHONE" ? toE164Kenya(req.contact.value) : req.contact.value.trim().toLowerCase();
    let customer = snapshot.customers.find((c) =>
      req.contact.type === "PHONE" ? c.phone === contact : c.email?.toLowerCase() === contact,
    );
    let created = false;
    if (!customer) {
      customer = {
        id: newId("cus"),
        businessId: campaign.businessId,
        name: req.displayName.trim(),
        phone: req.contact.type === "PHONE" ? contact : null,
        email: req.contact.type === "EMAIL" ? contact : null,
        customerCode: uniqueCustomerCode(new Set(snapshot.customers.map((c) => c.customerCode))),
      };
      insertCustomer(customer);
      created = true;
    }
    const membershipId = membershipIdFor(snapshot, campaign.id, customer.id);
    const isMember =
      snapshot.events.some((e) => e.membershipId === membershipId) ||
      snapshot.memberships.some((m) => m.id === membershipId);
    if (!isMember) {
      const joinedAt = new Date(now).toISOString();
      insertMembership({ id: membershipId, businessId: campaign.businessId, campaignId: campaign.id, customerId: customer.id, joinedAt });
      if (campaign.rules.welcomeBonus) {
        appendEvent({
          id: newId("evt"),
          type: "ADJUSTMENT",
          membershipId,
          campaignId: campaign.id,
          businessId: campaign.businessId,
          customerId: customer.id,
          customerDisplayName: customer.name,
          pointsDelta: campaign.rules.welcomeBonus,
          purchaseReference: "Welcome bonus",
          actorUserId: "system",
          createdAt: joinedAt,
          chainTx: {
            status: "NOT_SUBMITTED",
            network: "preprod",
            txHash: null,
            explorerUrl: null,
            submittedAt: null,
            confirmedAt: null,
            errorCode: null,
          },
        });
      }
      created = true;
    }
    return { campaignId: campaign.id, customerCode: customer.customerCode, created };
  });
}
