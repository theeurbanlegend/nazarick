import { STORAGE_KEYS } from "@/lib/constants";
import { getCustomerToken, setCustomerToken } from "@/lib/customer-session";
import { env } from "@/lib/env";
import { createHttpRequest, query } from "./http-api";
import type {
  CampaignPatch,
  CampaignRecord,
  CustomerRecord,
  EarnRequest,
  EarnResponse,
  JoinRequest,
  LoyaltySnapshot,
  MembershipRecord,
  NewCampaignInput,
} from "./loyalty-model";
import {
  ApiError,
  type Business,
  type Campaign,
  type CampaignRef,
  type CampaignStatus,
  type Customer,
  type EarningRule,
  type EventPage,
  type LoyaltyEvent,
  type Membership,
} from "./types";

/**
 * The counter, campaign, customer and card screens on the real backend
 * (NEXT_PUBLIC_API_MODE=http). It maps the contract's shapes onto the records
 * those screens already use, so they behave the same in both modes.
 */

export const isLive = env.apiMode === "http";

const request = createHttpRequest(env.apiBaseUrl);
const PAGE_SIZE = 100;
const MAX_PAGES = 20;

interface MemberListItem {
  customer: Customer;
  membership: Membership;
  campaign: CampaignRef;
  lastActivityAt: string | null;
}

interface PublicCampaignWire {
  joinCode: string;
  name: string;
  earningRuleSummary: string;
  rewardThreshold: number;
  rewardDescription: string;
  terms: string | null;
  status: CampaignStatus;
  business: Pick<Business, "name" | "category" | "location" | "logoUrl">;
}

interface CustomerLoyaltyWire {
  customer: Customer;
  memberships: { membership: Membership; campaign: PublicCampaignWire }[];
  recentEvents: LoyaltyEvent[];
}

interface JoinResponseWire {
  customer: Customer;
  membership: Membership;
  campaign: PublicCampaignWire;
  customerToken: string;
}

function merchantToken(): string {
  if (typeof window !== "undefined") {
    for (const store of [window.localStorage, window.sessionStorage]) {
      try {
        const token = (JSON.parse(store.getItem(STORAGE_KEYS.session) ?? "null") as { token?: string } | null)?.token;
        if (token) return token;
      } catch {
        continue;
      }
    }
  }
  throw new ApiError("UNAUTHENTICATED", "Please sign in again.", 401);
}

async function allPages<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T[]> {
  const token = merchantToken();
  const items: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await request<{ items: T[]; nextCursor: string | null }>(
      "GET",
      `${path}${query({ ...params, limit: PAGE_SIZE, cursor })}`,
      { token },
    );
    items.push(...result.items);
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return items;
}

function toRecord(campaign: Campaign): CampaignRecord {
  const { earningRule } = campaign;
  return {
    id: campaign.id,
    businessId: campaign.businessId,
    name: campaign.name,
    description: "",
    category: "OTHER",
    terms: campaign.terms,
    rules: {
      pointsPerVisit: earningRule.type === "PER_VISIT" ? earningRule.value : null,
      kesPerPoint: earningRule.type === "PER_AMOUNT" ? earningRule.value : null,
      minPurchaseKes: null,
      welcomeBonus: null,
    },
    reward: { name: campaign.rewardDescription, description: "", imageDataUrl: null },
    rewardThreshold: campaign.rewardThreshold,
    lifecycle: campaign.status === "ACTIVE" ? "ACTIVE" : "PAUSED",
    joinCode: campaign.joinCode,
    joinUrl: campaign.joinUrl,
    createdAt: campaign.createdAt,
    updatedAt: campaign.updatedAt,
  };
}

function ruleOf(rules: CampaignRecord["rules"]): EarningRule {
  return rules.pointsPerVisit !== null
    ? { type: "PER_VISIT", value: rules.pointsPerVisit }
    : { type: "PER_AMOUNT", value: rules.kesPerPoint ?? 1 };
}

let latest: LoyaltySnapshot | null = null;

export function latestSnapshot(): LoyaltySnapshot {
  return latest ?? { campaigns: [], customers: [], events: [], memberships: [] };
}

export async function liveSnapshot(businessId: string): Promise<LoyaltySnapshot> {
  const token = merchantToken();
  const [campaigns, members, events] = await Promise.all([
    request<{ items: Campaign[] }>("GET", "/campaigns", { token }),
    allPages<MemberListItem>("/merchant/customers"),
    allPages<EventPage["items"][number]>("/loyalty/events"),
  ]);
  const customers = new Map<string, CustomerRecord>();
  const memberships: MembershipRecord[] = [];
  for (const { customer, membership } of members) {
    customers.set(customer.id, {
      id: customer.id,
      businessId,
      name: customer.displayName,
      phone: null,
      email: null,
      customerCode: customer.customerCode,
    });
    memberships.push({
      id: membership.id,
      businessId,
      campaignId: membership.campaignId,
      customerId: membership.customerId,
      joinedAt: membership.joinedAt,
    });
  }
  latest = {
    campaigns: campaigns.items.map(toRecord).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    customers: [...customers.values()],
    events: events.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    memberships,
  };
  return latest;
}

export async function liveCreateCampaign(input: NewCampaignInput): Promise<CampaignRecord> {
  const created = await request<Campaign>("POST", "/campaigns", {
    token: merchantToken(),
    body: {
      name: input.name,
      earningRule: ruleOf(input.rules),
      rewardThreshold: input.rewardThreshold,
      rewardDescription: input.reward.name,
      terms: input.terms,
      status: "ACTIVE",
    },
  });
  return toRecord(created);
}

export async function liveUpdateCampaign(campaignId: string, patch: CampaignPatch): Promise<CampaignRecord> {
  const current = latestSnapshot().campaigns.find((c) => c.id === campaignId);
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) body.name = patch.name;
  if (patch.terms !== undefined) body.terms = patch.terms;
  if (patch.reward !== undefined && patch.reward.name !== current?.reward.name) body.rewardDescription = patch.reward.name;
  if (patch.lifecycle !== undefined) body.status = patch.lifecycle === "ACTIVE" ? "ACTIVE" : "PAUSED";
  if (patch.rewardThreshold !== undefined && patch.rewardThreshold !== current?.rewardThreshold) {
    body.rewardThreshold = patch.rewardThreshold;
  }
  if (patch.rules !== undefined) {
    const next = ruleOf(patch.rules);
    const before = current && ruleOf(current.rules);
    if (!before || before.type !== next.type || before.value !== next.value) body.earningRule = next;
  }
  return toRecord(await request<Campaign>("PATCH", `/campaigns/${encodeURIComponent(campaignId)}`, { token: merchantToken(), body }));
}

export function liveEarn(req: EarnRequest, idempotencyKey: string): Promise<EarnResponse> {
  const body: Record<string, unknown> = { membershipId: req.membershipId };
  if (req.purchaseAmountKes !== undefined) body.purchaseAmountKes = req.purchaseAmountKes;
  if (req.purchaseReference) body.purchaseReference = req.purchaseReference;
  return request<EarnResponse>("POST", "/loyalty/earn", { token: merchantToken(), idempotencyKey, body });
}

function publicRecord(campaign: PublicCampaignWire): CampaignRecord {
  const perVisit = /^(\d+) points? per visit$/.exec(campaign.earningRuleSummary);
  const perAmount = /KSh ([\d,]+)/.exec(campaign.earningRuleSummary);
  return {
    id: campaign.joinCode,
    businessId: "",
    name: campaign.name,
    description: campaign.earningRuleSummary,
    category: campaign.business.category,
    terms: campaign.terms,
    rules: {
      pointsPerVisit: perVisit ? Number(perVisit[1]) : perAmount ? null : 1,
      kesPerPoint: !perVisit && perAmount ? Number(perAmount[1].replace(/,/g, "")) : null,
      minPurchaseKes: null,
      welcomeBonus: null,
    },
    reward: { name: campaign.rewardDescription, description: "", imageDataUrl: null },
    rewardThreshold: campaign.rewardThreshold,
    lifecycle: campaign.status === "ACTIVE" ? "ACTIVE" : "PAUSED",
    joinCode: campaign.joinCode,
    joinUrl: "",
    createdAt: "",
    updatedAt: "",
  };
}

export interface LivePublicCampaign {
  campaign: CampaignRecord;
  business: Pick<Business, "name" | "category" | "location" | "logoUrl">;
  memberCount: number;
}

const asPublic = (campaign: PublicCampaignWire): LivePublicCampaign => ({
  campaign: publicRecord(campaign),
  business: campaign.business,
  memberCount: 0,
});

export async function livePublicCampaign(joinCode: string): Promise<LivePublicCampaign> {
  return asPublic(await request<PublicCampaignWire>("GET", `/public/campaigns/${encodeURIComponent(joinCode)}`));
}

export async function liveJoin(joinCode: string, req: JoinRequest): Promise<{ campaignId: string; customerCode: string; created: boolean }> {
  const joined = await request<JoinResponseWire>("POST", `/public/campaigns/${encodeURIComponent(joinCode)}/join`, {
    idempotencyKey: crypto.randomUUID(),
    body: req,
  });
  setCustomerToken(joined.customerToken);
  return { campaignId: joined.campaign.joinCode, customerCode: joined.customer.customerCode, created: true };
}

export interface LivePortal extends LivePublicCampaign {
  customer: Pick<CustomerRecord, "id" | "name" | "customerCode">;
  membership: Membership;
  events: LoyaltyEvent[];
  now: number;
}

/** The card of the customer this device joined as, for the campaign with this join code or id. */
export async function livePortal(campaignRef: string): Promise<LivePortal> {
  const missing = new ApiError("NOT_FOUND", "We couldn't find that loyalty card.", 404);
  const customerToken = getCustomerToken();
  if (!customerToken) throw missing;
  const me = await request<CustomerLoyaltyWire>("GET", "/customer/me", { customerToken });
  const found = me.memberships.find(
    (m) => m.campaign.joinCode === campaignRef || m.membership.campaignId === campaignRef,
  );
  if (!found) throw missing;
  return {
    ...asPublic(found.campaign),
    customer: { id: me.customer.id, name: me.customer.displayName, customerCode: me.customer.customerCode },
    membership: found.membership,
    events: me.recentEvents.filter((e) => e.membershipId === found.membership.id),
    now: Date.now(),
  };
}
