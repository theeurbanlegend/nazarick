import type { Api } from "@/api/api";
import type { Campaign, LoyaltyEvent, MerchantOverview } from "@/api/types";

const LOOKBACK_DAYS = 35;
const PAGE_SIZE = 100;
const MAX_PAGES = 10;

export interface DashboardData {
  overview: MerchantOverview;
  campaigns: Campaign[];
  /** Events from the last few weeks, newest first. */
  events: LoyaltyEvent[];
  /** When the data was loaded; used for relative dates and day buckets. */
  loadedAt: number;
}

/** Pages through GET /loyalty/events until it reaches events older than the look-back window. */
async function loadRecentEvents(api: Api, token: string, since: number): Promise<LoyaltyEvent[]> {
  const all: LoyaltyEvent[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { items, nextCursor } = await api.listEvents(token, { limit: PAGE_SIZE, cursor });
    all.push(...items);
    const oldest = items.at(-1);
    if (!nextCursor || !oldest || Date.parse(oldest.createdAt) < since) break;
    cursor = nextCursor;
  }
  return all.filter((e) => Date.parse(e.createdAt) >= since);
}

export async function loadDashboardData(api: Api, token: string): Promise<DashboardData> {
  const loadedAt = Date.now();
  const [overview, campaigns, events] = await Promise.all([
    api.getMerchantOverview(token),
    api.listCampaigns(token),
    loadRecentEvents(api, token, loadedAt - LOOKBACK_DAYS * 86_400_000),
  ]);
  return { overview, campaigns: campaigns.items, events, loadedAt };
}
