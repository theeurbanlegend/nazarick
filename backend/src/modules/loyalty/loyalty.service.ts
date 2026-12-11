import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  ERROR_CODES,
  QR_PAYLOAD_PREFIX,
  TOKEN_TYPES,
} from '../../common/constants';
import {
  AppException,
  notFound,
  validationFailed,
} from '../../common/errors/app.exception';
import {
  EarnResponse,
  LookupResult,
  LoyaltyEvent as EventView,
  Page,
  RedeemResponse,
} from '../../common/presenters/api-types';
import {
  presentCampaignRef,
  presentCustomer,
  presentEvent,
  presentMembership,
  presentRedemption,
} from '../../common/presenters/presenters';
import { Principal } from '../../common/types/auth';
import {
  CampaignStatus,
  ChainStatus,
  EarningRuleType,
  EventType,
} from '../../common/types/enums';
import { normalizeCustomerCode } from '../../common/util/codes';
import { isUuid } from '../../common/util/cursor';
import {
  Campaign,
  ChainTransaction,
  LoyaltyEvent,
  Membership,
  Redemption,
} from '../../database/entities';
import {
  CustomerRepository,
  MembershipRepository,
} from '../../database/repositories';
import { AppConfig } from '../../config/app-config.service';
import { ChainAnchoringService } from '../chain/chain-anchoring.service';
import { LedgerService } from '../ledger/ledger.service';
import {
  EarnRequestDto,
  ListEventsQueryDto,
  RedeemRequestDto,
} from './dto/loyalty.dto';

interface Actor {
  userId: string;
  businessId: string;
}

@Injectable()
export class LoyaltyService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly customers: CustomerRepository,
    private readonly memberships: MembershipRepository,
    private readonly ledger: LedgerService,
    private readonly anchoring: ChainAnchoringService,
    private readonly config: AppConfig,
  ) {}

  async lookup(businessId: string, rawCode: string): Promise<LookupResult> {
    const code = normalizeCustomerCode(
      rawCode.trim().toLowerCase().startsWith(QR_PAYLOAD_PREFIX)
        ? rawCode.trim().slice(QR_PAYLOAD_PREFIX.length)
        : rawCode,
    );
    const customer = await this.customers.findOneBy({ customerCode: code });
    if (!customer) throw notFound('Customer');

    const memberships = await this.memberships
      .createQueryBuilder('m')
      .innerJoinAndSelect('m.campaign', 'c')
      .where('m.customerId = :customerId', { customerId: customer.id })
      .andWhere('c.businessId = :businessId', { businessId })
      .orderBy('m.joinedAt', 'DESC')
      .addOrderBy('m.id', 'DESC')
      .getMany();
    const balances = await this.ledger.balances(memberships.map((m) => m.id));

    return {
      customer: presentCustomer(customer),
      memberships: memberships.map((m) => ({
        membership: presentMembership(
          m,
          balances.get(m.id)!,
          m.campaign!.rewardThreshold,
        ),
        campaign: presentCampaignRef(m.campaign!),
      })),
    };
  }

  async earn(actor: Actor, dto: EarnRequestDto): Promise<EarnResponse> {
    const { membership, campaign } = await this.findMembership(
      actor,
      dto.membershipId,
    );
    this.assertActive(campaign);
    const points = this.pointsFor(campaign, dto.purchaseAmountKes);

    const { event } = await this.dataSource.transaction((tx) =>
      this.recordEvent(tx, actor, membership, {
        type: EventType.EARN,
        pointsDelta: points,
        purchaseAmountKes:
          campaign.earningRuleType === EarningRuleType.PER_AMOUNT
            ? dto.purchaseAmountKes!
            : null,
        purchaseReference: dto.purchaseReference ?? null,
      }),
    );

    return {
      event: await this.eventView(event.id),
      membership: await this.membershipView(membership, campaign),
    };
  }

  async redeem(actor: Actor, dto: RedeemRequestDto): Promise<RedeemResponse> {
    const { membership, campaign } = await this.findMembership(
      actor,
      dto.membershipId,
    );
    this.assertActive(campaign);

    const required = campaign.rewardThreshold;
    const outcome = await this.dataSource.transaction(async (tx) => {
      // Serialises redemptions per membership so two counters can't spend the same points.
      await tx.findOne(Membership, {
        where: { id: membership.id },
        lock: { mode: 'pessimistic_write' },
      });
      const balance = await this.ledger.balance(membership.id, tx);
      if (balance.spendable < required) {
        if (balance.spendable + balance.pending < required) {
          throw this.insufficientPoints(balance, required);
        }
        return { confirming: true as const, balance };
      }
      const recorded = await this.recordEvent(tx, actor, membership, {
        type: EventType.REDEEM,
        pointsDelta: -campaign.rewardThreshold,
        purchaseAmountKes: null,
        purchaseReference: null,
      });
      const redemption = await tx.save(
        tx.create(Redemption, {
          membershipId: membership.id,
          campaignId: campaign.id,
          loyaltyEventId: recorded.event.id,
          rewardDescriptionSnapshot: campaign.rewardDescription,
          redeemedBy: actor.userId,
        }),
      );
      return { confirming: false as const, ...recorded, redemption };
    });
    if (outcome.confirming) {
      // Outside the transaction: the membership lock must not wait on the chain.
      const retryAfterSeconds = await this.anchoring.requestExpress(
        actor.businessId,
        membership.id,
      );
      throw this.pointsConfirming(outcome.balance, required, retryAfterSeconds);
    }
    const { event, redemption } = outcome;

    return {
      event: await this.eventView(event.id),
      redemption: presentRedemption(redemption),
      membership: await this.membershipView(membership, campaign),
    };
  }

  async getEvent(principal: Principal, eventId: string): Promise<EventView> {
    const view = await this.ledger.findEvent({
      eventId,
      ...(principal.kind === TOKEN_TYPES.CUSTOMER
        ? { customerId: principal.customerId }
        : { businessId: principal.businessId ?? '' }),
    });
    if (!view) {
      throw notFound('Event');
    }
    return presentEvent(view);
  }

  async listEvents(
    businessId: string,
    query: ListEventsQueryDto,
  ): Promise<Page<EventView>> {
    const { items, nextCursor } = await this.ledger.findEvents(
      {
        businessId,
        campaignId: query.campaignId,
        membershipId: query.membershipId,
      },
      query.limit,
      query.cursor,
    );
    return { items: items.map(presentEvent), nextCursor };
  }

  private async findMembership(
    actor: Actor,
    membershipId: string,
  ): Promise<{ membership: Membership; campaign: Campaign }> {
    if (!isUuid(membershipId)) throw notFound('Membership');
    const membership = await this.memberships.findOne({
      where: { id: membershipId },
      relations: { campaign: true },
    });
    if (
      !membership?.campaign ||
      membership.campaign.businessId !== actor.businessId
    ) {
      throw notFound('Membership');
    }
    return { membership, campaign: membership.campaign };
  }

  private assertActive(campaign: Campaign): void {
    if (campaign.status !== CampaignStatus.ACTIVE) {
      throw new AppException(
        ERROR_CODES.CAMPAIGN_PAUSED,
        campaign.status === CampaignStatus.PAUSED
          ? 'This campaign is paused, so points can’t be earned or redeemed'
          : 'This campaign isn’t active yet, so points can’t be earned or redeemed',
      );
    }
  }

  private pointsFor(campaign: Campaign, purchaseAmountKes?: number): number {
    if (campaign.earningRuleType === EarningRuleType.PER_VISIT) {
      return campaign.earningRuleValue;
    }
    if (purchaseAmountKes === undefined) {
      throw validationFailed(
        'purchaseAmountKes',
        'purchaseAmountKes is required for this campaign',
      );
    }
    const points = Math.floor(purchaseAmountKes / campaign.earningRuleValue);
    if (points < 1) {
      throw validationFailed(
        'purchaseAmountKes',
        `A purchase of at least KSh ${campaign.earningRuleValue} is needed to earn a point`,
      );
    }
    return points;
  }

  private async recordEvent(
    tx: EntityManager,
    actor: Actor,
    membership: Membership,
    fields: Pick<
      LoyaltyEvent,
      'type' | 'pointsDelta' | 'purchaseAmountKes' | 'purchaseReference'
    >,
  ): Promise<{ event: LoyaltyEvent; chainTx: ChainTransaction }> {
    const event = await tx.save(
      tx.create(LoyaltyEvent, {
        ...fields,
        membershipId: membership.id,
        campaignId: membership.campaignId,
        businessId: actor.businessId,
        customerId: membership.customerId,
        actorUserId: actor.userId,
      }),
    );
    const chainTx = await tx.save(
      tx.create(ChainTransaction, {
        loyaltyEventId: event.id,
        network: this.config.get('CARDANO_NETWORK'),
        status: ChainStatus.NOT_SUBMITTED,
      }),
    );
    return { event, chainTx };
  }

  private insufficientPoints(
    balance: { spendable: number; pending: number },
    required: number,
  ): AppException {
    const confirming =
      balance.pending > 0 ? ` (${balance.pending} more still confirming)` : '';
    return new AppException(
      ERROR_CODES.INSUFFICIENT_POINTS,
      `Customer has ${balance.spendable} spendable points${confirming}; this reward needs ${required}.`,
      { spendable: balance.spendable, pending: balance.pending, required },
    );
  }

  private pointsConfirming(
    balance: { spendable: number; pending: number },
    required: number,
    retryAfterSeconds: number,
  ): AppException {
    return new AppException(
      ERROR_CODES.POINTS_CONFIRMING,
      `${required - balance.spendable} of the points this reward needs are still being recorded on Cardano.`,
      {
        spendable: balance.spendable,
        pending: balance.pending,
        required,
        retryAfterSeconds,
      },
    );
  }

  private async eventView(eventId: string): Promise<EventView> {
    const view = await this.ledger.findEvent({ eventId });
    return presentEvent(view!);
  }

  private async membershipView(membership: Membership, campaign: Campaign) {
    const balance = await this.ledger.balance(membership.id);
    return presentMembership(membership, balance, campaign.rewardThreshold);
  }
}
