import type { CampaignPatch, CampaignRecord, NewCampaignInput } from "@/api/loyalty-model";
import { insertCampaign, loyaltySnapshot, patchCampaign } from "@/api/mock-store";
import { ApiError, type LoyaltyEvent } from "@/api/types";
import { MOCK_LATENCY_MS } from "./constants";
import {
  deriveCampaignViews,
  deriveCustomerViews,
  type CampaignView,
  type CustomerView,
} from "./loyalty-derive";

/**
 * Async access to the shared mock loyalty store for the campaign and customer
 * screens. Mock data only: no network calls. Latency and the `jp.mock.fail`
 * flag (see api/mock-api.ts) behave like the mock API, so loading and error
 * states can be seen.
 */

const FAIL_FLAG = "jp.mock.fail";

export function settle<T>(produce: () => T): Promise<T> {
  return new Promise((resolve, reject) =>
    setTimeout(() => {
      try {
        if (typeof window !== "undefined" && window.sessionStorage.getItem(FAIL_FLAG) === "1") {
          throw new ApiError("INTERNAL", "Something went wrong on our side. Please try again.", 500);
        }
        resolve(produce());
      } catch (error) {
        reject(error);
      }
    }, MOCK_LATENCY_MS),
  );
}

export const notFound = (what: string) => new ApiError("NOT_FOUND", `We couldn't find that ${what}.`, 404);

export interface CampaignsData {
  views: CampaignView[];
  events: LoyaltyEvent[];
  /** Joins with no activity yet (they still count as participants). */
  joins: { customerId: string }[];
  now: number;
}

export function fetchCampaigns(businessId: string): Promise<CampaignsData> {
  return settle(() => {
    const now = Date.now();
    const snapshot = loyaltySnapshot(businessId, now);
    return { views: deriveCampaignViews(snapshot), events: snapshot.events, joins: snapshot.memberships, now };
  });
}

export interface CampaignData {
  view: CampaignView;
  /** This campaign's events, newest first. */
  events: LoyaltyEvent[];
  now: number;
}

export function fetchCampaign(businessId: string, campaignId: string): Promise<CampaignData> {
  return settle(() => {
    const now = Date.now();
    const snapshot = loyaltySnapshot(businessId, now);
    const view = deriveCampaignViews(snapshot).find((v) => v.campaign.id === campaignId);
    if (!view) throw notFound("campaign");
    return { view, events: snapshot.events.filter((e) => e.campaignId === campaignId), now };
  });
}

export function createCampaign(
  business: { id: string; name: string },
  input: NewCampaignInput,
): Promise<CampaignRecord> {
  return settle(() => insertCampaign(business.id, business.name, input, Date.now()));
}

/**
 * Edits, pauses or resumes a campaign. Like the API (409 CAMPAIGN_LOCKED),
 * the earning rate and reward threshold can't change once it has members,
 * so existing balances keep their meaning.
 */
export function updateCampaign(businessId: string, campaignId: string, patch: CampaignPatch): Promise<CampaignRecord> {
  return settle(() => {
    const now = Date.now();
    const snapshot = loyaltySnapshot(businessId, now);
    const view = deriveCampaignViews(snapshot).find((v) => v.campaign.id === campaignId);
    if (!view) throw notFound("campaign");
    const current = view.campaign;
    const touchesRules =
      (patch.rules !== undefined &&
        (patch.rules.pointsPerVisit !== current.rules.pointsPerVisit ||
          patch.rules.kesPerPoint !== current.rules.kesPerPoint)) ||
      (patch.rewardThreshold !== undefined && patch.rewardThreshold !== current.rewardThreshold);
    if (touchesRules && view.stats.members > 0) {
      throw new ApiError(
        "CAMPAIGN_LOCKED",
        "Earning rules and the reward threshold can't change once customers have joined.",
        409,
      );
    }
    return patchCampaign(businessId, campaignId, patch, now)!;
  });
}

export interface CustomersData {
  customers: CustomerView[];
  campaigns: CampaignRecord[];
  now: number;
}

export function fetchCustomers(businessId: string): Promise<CustomersData> {
  return settle(() => {
    const now = Date.now();
    const snapshot = loyaltySnapshot(businessId, now);
    return { customers: deriveCustomerViews(snapshot, now), campaigns: snapshot.campaigns, now };
  });
}

export interface CustomerData {
  view: CustomerView;
  /** This customer's events, newest first. */
  events: LoyaltyEvent[];
  campaigns: CampaignRecord[];
  now: number;
}

export function fetchCustomer(businessId: string, customerId: string): Promise<CustomerData> {
  return settle(() => {
    const now = Date.now();
    const snapshot = loyaltySnapshot(businessId, now);
    const view = deriveCustomerViews(snapshot, now).find((v) => v.customer.id === customerId);
    if (!view) throw notFound("customer");
    return {
      view,
      events: snapshot.events.filter((e) => e.customerId === customerId),
      campaigns: snapshot.campaigns,
      now,
    };
  });
}
