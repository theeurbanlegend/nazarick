import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  BusinessCategory,
  CampaignStatus,
  ContactType,
  EarningRuleType,
  EventType,
} from '../../common/types/enums';

export interface SeedFixture {
  merchant: {
    email: string;
    password: string;
    business: {
      name: string;
      category: BusinessCategory;
      location: string;
      contactPhone?: string | null;
      contactEmail?: string | null;
    };
  };
  admin?: { email: string; password: string };
  campaigns: {
    key: string;
    joinCode: string;
    name: string;
    earningRule: { type: EarningRuleType; value: number };
    rewardThreshold: number;
    rewardDescription: string;
    terms: string | null;
    status: CampaignStatus;
    daysAgo: number;
  }[];
  customers: {
    key: string;
    displayName: string;
    contact: { type: ContactType; value: string };
    customerCode: string;
  }[];
  memberships: {
    customer: string;
    campaign: string;
    daysAgo: number;
    history: {
      type: EventType.EARN | EventType.REDEEM;
      daysAgo: number;
      purchaseAmountKes?: number;
      pending?: boolean;
    }[];
  }[];
}

export function loadSeedFixture(path: string): SeedFixture {
  return JSON.parse(readFileSync(resolve(path), 'utf8')) as SeedFixture;
}
