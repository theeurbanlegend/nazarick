import { EXPLORER_TX_URLS, JOIN_PATH, QR_PAYLOAD_PREFIX } from '../constants';
import { EarningRuleType } from '../types/enums';
import {
  Business,
  Campaign,
  ChainTransaction,
  Checkpoint,
  Customer,
  LoyaltyEvent,
  Membership,
  Redemption,
  User,
} from '../../database/entities';
import { Balance } from '../../modules/ledger/balance';
import * as Api from './api-types';

const iso = (date: Date): string => date.toISOString();
const isoOrNull = (date: Date | null): string | null =>
  date ? date.toISOString() : null;

export function presentUser(user: User, businessId: string | null): Api.User {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    businessId,
    createdAt: iso(user.createdAt),
  };
}

export function presentBusiness(business: Business): Api.Business {
  return {
    id: business.id,
    name: business.name,
    category: business.category,
    location: business.location,
    logoUrl: business.logoUrl,
    contactPhone: business.contactPhone,
    contactEmail: business.contactEmail,
    status: business.status,
    createdAt: iso(business.createdAt),
  };
}

export function joinUrlFor(frontendBaseUrl: string, joinCode: string): string {
  return `${frontendBaseUrl.replace(/\/+$/, '')}${JOIN_PATH}${encodeURIComponent(joinCode)}`;
}

export function presentCampaign(
  campaign: Campaign,
  memberCount: number,
  frontendBaseUrl: string,
): Api.Campaign {
  return {
    id: campaign.id,
    businessId: campaign.businessId,
    name: campaign.name,
    earningRule: {
      type: campaign.earningRuleType,
      value: campaign.earningRuleValue,
    },
    rewardThreshold: campaign.rewardThreshold,
    rewardDescription: campaign.rewardDescription,
    terms: campaign.terms,
    status: campaign.status,
    joinCode: campaign.joinCode,
    joinUrl: joinUrlFor(frontendBaseUrl, campaign.joinCode),
    memberCount,
    createdAt: iso(campaign.createdAt),
    updatedAt: iso(campaign.updatedAt),
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function earningRuleSummary(campaign: Campaign): string {
  if (campaign.earningRuleType === EarningRuleType.PER_VISIT) {
    return `${plural(campaign.earningRuleValue, 'point')} per visit`;
  }
  return `1 point per KSh ${campaign.earningRuleValue.toLocaleString('en-KE')} spent`;
}

export function presentPublicCampaign(
  campaign: Campaign,
  business: Business,
): Api.PublicCampaign {
  return {
    joinCode: campaign.joinCode,
    name: campaign.name,
    earningRuleSummary: earningRuleSummary(campaign),
    rewardThreshold: campaign.rewardThreshold,
    rewardDescription: campaign.rewardDescription,
    terms: campaign.terms,
    status: campaign.status,
    business: {
      name: business.name,
      category: business.category,
      location: business.location,
      logoUrl: business.logoUrl,
    },
  };
}

export function presentCampaignRef(campaign: Campaign): Api.CampaignRef {
  return {
    id: campaign.id,
    name: campaign.name,
    status: campaign.status,
    rewardThreshold: campaign.rewardThreshold,
    rewardDescription: campaign.rewardDescription,
  };
}

export function qrPayloadFor(customerCode: string): string {
  return `${QR_PAYLOAD_PREFIX}${customerCode}`;
}

export function presentCustomer(customer: Customer): Api.Customer {
  return {
    id: customer.id,
    displayName: customer.displayName,
    customerCode: customer.customerCode,
    qrPayload: qrPayloadFor(customer.customerCode),
    createdAt: iso(customer.createdAt),
  };
}

export function progressFor(
  spendable: number,
  threshold: number,
): Api.Progress {
  const available = Math.max(0, spendable);
  const rewardsAvailable = Math.floor(available / threshold);
  const current = rewardsAvailable > 0 ? threshold : available % threshold;
  return {
    current,
    threshold,
    percent: Math.min(100, Math.floor((current * 100) / threshold)),
    rewardsAvailable,
  };
}

export function presentMembership(
  membership: Membership,
  balance: Balance,
  rewardThreshold: number,
): Api.Membership {
  return {
    id: membership.id,
    campaignId: membership.campaignId,
    customerId: membership.customerId,
    balance: {
      total: balance.spendable + balance.pending,
      pending: balance.pending,
      spendable: balance.spendable,
    },
    progress: progressFor(balance.spendable, rewardThreshold),
    joinedAt: iso(membership.joinedAt),
  };
}

export function presentChainTx(tx: ChainTransaction): Api.ChainTx {
  const explorerBase = EXPLORER_TX_URLS[tx.network] ?? null;
  return {
    status: tx.status,
    network: tx.network,
    txHash: tx.txHash,
    explorerUrl:
      tx.txHash && explorerBase ? `${explorerBase}${tx.txHash}` : null,
    submittedAt: isoOrNull(tx.submittedAt),
    confirmedAt: isoOrNull(tx.confirmedAt),
    errorCode: tx.errorCode,
  };
}

// Only confirmed checkpoints are presented, so the hash and date are set.
export function presentCheckpoint(cp: Checkpoint): Api.Checkpoint {
  const explorerBase = EXPLORER_TX_URLS[cp.network] ?? null;
  return {
    epoch: cp.epoch,
    txHash: cp.txHash!,
    explorerUrl: explorerBase ? `${explorerBase}${cp.txHash}` : null,
    stateRoot: cp.stateRoot,
    eventsRoot: cp.eventsRoot,
    confirmedAt: iso(cp.confirmedAt!),
  };
}

export interface EventView {
  event: LoyaltyEvent;
  chainTx: ChainTransaction;
  customerDisplayName: string;
}

export function presentEvent(view: EventView): Api.LoyaltyEvent {
  const { event } = view;
  return {
    id: event.id,
    type: event.type,
    membershipId: event.membershipId,
    campaignId: event.campaignId,
    businessId: event.businessId,
    customerId: event.customerId,
    customerDisplayName: view.customerDisplayName,
    pointsDelta: event.pointsDelta,
    purchaseReference: event.purchaseReference,
    actorUserId: event.actorUserId,
    createdAt: iso(event.createdAt),
    chainTx: presentChainTx(view.chainTx),
  };
}

export function presentRedemption(redemption: Redemption): Api.Redemption {
  return {
    id: redemption.id,
    membershipId: redemption.membershipId,
    campaignId: redemption.campaignId,
    eventId: redemption.loyaltyEventId,
    rewardDescriptionSnapshot: redemption.rewardDescriptionSnapshot,
    redeemedBy: redemption.redeemedBy,
    redeemedAt: iso(redemption.redeemedAt),
  };
}
