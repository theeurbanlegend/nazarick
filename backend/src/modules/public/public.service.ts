import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  CODE_GENERATION_MAX_ATTEMPTS,
  ERROR_CODES,
} from '../../common/constants';
import { AppException, notFound } from '../../common/errors/app.exception';
import {
  JoinResponse,
  PublicCampaign,
} from '../../common/presenters/api-types';
import {
  presentCustomer,
  presentMembership,
  presentPublicCampaign,
} from '../../common/presenters/presenters';
import { CampaignStatus, MerchantStatus } from '../../common/types/enums';
import { generateCustomerCode } from '../../common/util/codes';
import { normalizeContact } from '../../common/util/contact';
import { isUniqueViolation } from '../../common/util/unique-violation';
import {
  Business,
  Campaign,
  Customer,
  Membership,
} from '../../database/entities';
import { CampaignRepository } from '../../database/repositories';
import { AppConfig } from '../../config/app-config.service';
import { TokenService } from '../auth/token.service';
import { LedgerService } from '../ledger/ledger.service';
import { JoinRequestDto } from './dto/join.dto';

export interface JoinResult {
  created: boolean;
  body: JoinResponse;
}

@Injectable()
export class PublicService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly campaigns: CampaignRepository,
    private readonly tokens: TokenService,
    private readonly ledger: LedgerService,
    private readonly config: AppConfig,
  ) {}

  async getCampaign(joinCode: string): Promise<PublicCampaign> {
    const { campaign, business } = await this.findVisible(joinCode);
    return presentPublicCampaign(campaign, business);
  }

  async join(joinCode: string, dto: JoinRequestDto): Promise<JoinResult> {
    const { campaign, business } = await this.findVisible(joinCode);
    if (campaign.status !== CampaignStatus.ACTIVE) {
      throw new AppException(
        ERROR_CODES.CAMPAIGN_PAUSED,
        campaign.status === CampaignStatus.PAUSED
          ? 'This campaign is paused and isn’t accepting new members right now'
          : 'This campaign isn’t open for members yet',
      );
    }
    const contactValue = normalizeContact(
      dto.contact.type,
      dto.contact.value,
      this.config.get('DEFAULT_PHONE_COUNTRY_CODE'),
    );

    const { customer, membership, created } = await this.withUniqueRetry(() =>
      this.dataSource.transaction(async (tx) => {
        const customer = await this.findOrCreateCustomer(tx, dto, contactValue);
        const existing = await tx.findOneBy(Membership, {
          campaignId: campaign.id,
          customerId: customer.id,
        });
        if (existing) return { customer, membership: existing, created: false };
        const membership = await tx.save(
          tx.create(Membership, {
            campaignId: campaign.id,
            customerId: customer.id,
          }),
        );
        return { customer, membership, created: true };
      }),
    );

    const balance = await this.ledger.balance(membership.id);
    return {
      created,
      body: {
        customer: presentCustomer(customer),
        membership: presentMembership(
          membership,
          balance,
          campaign.rewardThreshold,
        ),
        campaign: presentPublicCampaign(campaign, business),
        customerToken: await this.tokens.signCustomer(customer.id),
      },
    };
  }

  private async findVisible(
    joinCode: string,
  ): Promise<{ campaign: Campaign; business: Business }> {
    const campaign = await this.campaigns.findOne({
      where: { joinCode: joinCode.trim().toUpperCase() },
      relations: { business: true },
    });
    if (
      !campaign?.business ||
      campaign.business.status === MerchantStatus.SUSPENDED
    ) {
      throw notFound('Campaign');
    }
    return { campaign, business: campaign.business };
  }

  private async findOrCreateCustomer(
    tx: EntityManager,
    dto: JoinRequestDto,
    contactValue: string,
  ): Promise<Customer> {
    const existing = await tx.findOneBy(Customer, {
      contactType: dto.contact.type,
      contactValue,
    });
    if (existing) return existing;
    return tx.save(
      tx.create(Customer, {
        displayName: dto.displayName,
        contactType: dto.contact.type,
        contactValue,
        customerCode: generateCustomerCode(),
      }),
    );
  }

  // Concurrent joins (same contact, or a customer-code collision) surface as unique
  // violations; re-running the transaction then finds the row the other request made.
  private async withUniqueRetry<T>(work: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await work();
      } catch (error) {
        if (
          !isUniqueViolation(error) ||
          attempt >= CODE_GENERATION_MAX_ATTEMPTS
        ) {
          throw error;
        }
      }
    }
  }
}
