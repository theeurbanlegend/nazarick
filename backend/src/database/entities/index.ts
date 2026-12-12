import { Business } from './business.entity';
import { Campaign } from './campaign.entity';
import { ChainBatch } from './chain-batch.entity';
import { ChainTransaction } from './chain-transaction.entity';
import { Checkpoint } from './checkpoint.entity';
import { Customer } from './customer.entity';
import { IdempotencyRecord } from './idempotency-record.entity';
import { LoyaltyEvent } from './loyalty-event.entity';
import { Membership } from './membership.entity';
import { Redemption } from './redemption.entity';
import { User } from './user.entity';

export {
  Business,
  Campaign,
  ChainBatch,
  ChainTransaction,
  Checkpoint,
  Customer,
  IdempotencyRecord,
  LoyaltyEvent,
  Membership,
  Redemption,
  User,
};

export const ENTITIES = [
  User,
  Business,
  Campaign,
  Customer,
  Membership,
  LoyaltyEvent,
  Checkpoint,
  ChainBatch,
  ChainTransaction,
  Redemption,
  IdempotencyRecord,
];
