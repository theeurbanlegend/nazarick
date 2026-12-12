import { Injectable } from '@nestjs/common';
import { campaignTag } from 'nazarick-off-chain/points';
import { FAKE_CHAIN } from '../../common/constants';
import { AppConfig } from '../../config/app-config.service';
import { holderRef } from './holder-ref';

export interface PositionKey {
  owner: string;
  campaignTag: string;
}

/** Where a membership's points live on-chain: salted hashes of internal ids, nothing personal. */
@Injectable()
export class PositionKeys {
  constructor(private readonly config: AppConfig) {}

  of(membership: { customerId: string; campaignId: string }): PositionKey {
    const salt =
      this.config.get('PLATFORM_OWNER_SALT') ?? FAKE_CHAIN.OWNER_SALT;
    return {
      owner: holderRef(salt, membership.customerId),
      campaignTag: campaignTag(membership.campaignId),
    };
  }
}
