import {
  BusinessCategory,
  CampaignStatus,
  ChainStatus,
  EarningRuleType,
  EventType,
  MerchantStatus,
  Network,
  UserRole,
} from '../types/enums';

export interface User {
  id: string;
  email: string;
  role: UserRole;
  businessId: string | null;
  createdAt: string;
}

export interface Business {
  id: string;
  name: string;
  category: BusinessCategory;
  location: string;
  logoUrl: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  status: MerchantStatus;
  createdAt: string;
}

export interface AuthMe {
  user: User;
  business: Business | null;
}

export interface AuthResponse extends AuthMe {
  token: string;
}

export interface EarningRule {
  type: EarningRuleType;
  value: number;
}

export interface Campaign {
  id: string;
  businessId: string;
  name: string;
  earningRule: EarningRule;
  rewardThreshold: number;
  rewardDescription: string;
  terms: string | null;
  status: CampaignStatus;
  joinCode: string;
  joinUrl: string;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicCampaign {
  joinCode: string;
  name: string;
  earningRuleSummary: string;
  rewardThreshold: number;
  rewardDescription: string;
  terms: string | null;
  status: CampaignStatus;
  business: {
    name: string;
    category: BusinessCategory;
    location: string;
    logoUrl: string | null;
  };
}

export interface CampaignRef {
  id: string;
  name: string;
  status: CampaignStatus;
  rewardThreshold: number;
  rewardDescription: string;
}

export interface Customer {
  id: string;
  displayName: string;
  customerCode: string;
  qrPayload: string;
  createdAt: string;
}

export interface Progress {
  current: number;
  threshold: number;
  percent: number;
  rewardsAvailable: number;
}

export interface Membership {
  id: string;
  campaignId: string;
  customerId: string;
  balance: { total: number; pending: number; spendable: number };
  progress: Progress;
  joinedAt: string;
}

export interface JoinResponse {
  customer: Customer;
  membership: Membership;
  campaign: PublicCampaign;
  customerToken: string;
}

export interface ChainTx {
  status: ChainStatus;
  network: Network;
  txHash: string | null;
  explorerUrl: string | null;
  submittedAt: string | null;
  confirmedAt: string | null;
  errorCode: string | null;
}

export interface LoyaltyEvent {
  id: string;
  type: EventType;
  membershipId: string;
  campaignId: string;
  businessId: string;
  customerId: string;
  customerDisplayName: string;
  pointsDelta: number;
  purchaseReference: string | null;
  actorUserId: string;
  createdAt: string;
  chainTx: ChainTx;
}

export interface CustomerLoyalty {
  customer: Customer;
  memberships: { membership: Membership; campaign: PublicCampaign }[];
  recentEvents: LoyaltyEvent[];
}

export interface LookupResult {
  customer: Customer;
  memberships: { membership: Membership; campaign: CampaignRef }[];
}

export interface Redemption {
  id: string;
  membershipId: string;
  campaignId: string;
  eventId: string;
  rewardDescriptionSnapshot: string;
  redeemedBy: string;
  redeemedAt: string;
}

export interface EarnResponse {
  event: LoyaltyEvent;
  membership: Membership;
}

export interface RedeemResponse extends EarnResponse {
  redemption: Redemption;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface MerchantOverview {
  customerCount: number;
  pointsIssued: number;
  pointsRedeemed: number;
  pointsOutstanding: number;
  rewardsRedeemed: number;
  activeCampaigns: number;
  chain: { pending: number; failed: number; confirmed: number };
  recentEvents: LoyaltyEvent[];
}

export interface MemberListItem {
  customer: Customer;
  membership: Membership;
  campaign: CampaignRef;
  lastActivityAt: string | null;
}

export interface AdminMerchant {
  id: string;
  ownerEmail: string;
  business: Business;
  status: MerchantStatus;
  campaignCount: number;
  createdAt: string;
}

export interface Health {
  status: 'ok';
  network: Network;
  chainProvider: 'UP' | 'DOWN';
  version: string;
}

export interface Checkpoint {
  epoch: number;
  txHash: string;
  explorerUrl: string | null;
  stateRoot: string;
  eventsRoot: string;
  confirmedAt: string;
}

export interface TokenHolding {
  membershipId: string;
  network: string;
  policyId: string;
  assetName: string;
  quantity: number;
  membershipToken: boolean;
  positionAddress: string;
  utxoRef: string;
  explorerUrl: string | null;
  confirmedBalance: number;
  matchesLedger: boolean;
  asOf: string;
}

export interface BalanceProof {
  membershipId: string;
  checkpoint: Checkpoint;
  shopRoot: string;
  shop: { key: string; proof: object[] };
  membership: { key: string; value: { balance: number }; proof: object[] };
  verified: boolean;
}
