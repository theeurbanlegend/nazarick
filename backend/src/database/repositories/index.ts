import { BusinessRepository } from './business.repository';
import { CampaignRepository } from './campaign.repository';
import { ChainTransactionRepository } from './chain-transaction.repository';
import { CheckpointRepository } from './checkpoint.repository';
import { CustomerRepository } from './customer.repository';
import { IdempotencyRecordRepository } from './idempotency-record.repository';
import { LoyaltyEventRepository } from './loyalty-event.repository';
import { MembershipRepository } from './membership.repository';
import { RedemptionRepository } from './redemption.repository';
import { UserRepository } from './user.repository';

export {
  BusinessRepository,
  CampaignRepository,
  ChainTransactionRepository,
  CheckpointRepository,
  CustomerRepository,
  IdempotencyRecordRepository,
  LoyaltyEventRepository,
  MembershipRepository,
  RedemptionRepository,
  UserRepository,
};

export const REPOSITORIES = [
  UserRepository,
  BusinessRepository,
  CampaignRepository,
  CustomerRepository,
  MembershipRepository,
  LoyaltyEventRepository,
  ChainTransactionRepository,
  CheckpointRepository,
  RedemptionRepository,
  IdempotencyRecordRepository,
];
