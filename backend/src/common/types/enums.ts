export enum UserRole {
  MERCHANT_OWNER = 'MERCHANT_OWNER',
  ADMIN = 'ADMIN',
}

export enum MerchantStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
}

export enum BusinessCategory {
  BARBERSHOP = 'BARBERSHOP',
  SALON = 'SALON',
  CAFE = 'CAFE',
  RESTAURANT = 'RESTAURANT',
  BOUTIQUE = 'BOUTIQUE',
  CAR_WASH = 'CAR_WASH',
  OTHER = 'OTHER',
}

export enum EarningRuleType {
  PER_VISIT = 'PER_VISIT',
  PER_AMOUNT = 'PER_AMOUNT',
}

export enum CampaignStatus {
  DRAFT = 'DRAFT',
  ACTIVE = 'ACTIVE',
  PAUSED = 'PAUSED',
}

export enum ContactType {
  PHONE = 'PHONE',
  EMAIL = 'EMAIL',
}

export enum EventType {
  EARN = 'EARN',
  REDEEM = 'REDEEM',
  ADJUSTMENT = 'ADJUSTMENT',
}

export enum ChainStatus {
  NOT_SUBMITTED = 'NOT_SUBMITTED',
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  FAILED = 'FAILED',
}

export enum Network {
  PREPROD = 'preprod',
  PREVIEW = 'preview',
  MAINNET = 'mainnet',
  DEVNET = 'devnet',
}
