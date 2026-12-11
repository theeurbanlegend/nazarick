import { Injectable } from '@nestjs/common';
import { OVERVIEW_RECENT_EVENTS_LIMIT } from '../../common/constants';
import {
  MemberListItem,
  MerchantOverview,
  Page,
} from '../../common/presenters/api-types';
import {
  presentCampaignRef,
  presentCustomer,
  presentEvent,
  presentMembership,
} from '../../common/presenters/presenters';
import {
  CampaignStatus,
  ChainStatus,
  EventType,
} from '../../common/types/enums';
import { decodeCursor, encodeCursor, isUuid } from '../../common/util/cursor';
import {
  CampaignRepository,
  MembershipRepository,
} from '../../database/repositories';
import { LedgerService } from '../ledger/ledger.service';

interface OverviewRow {
  points_issued: string;
  points_redeemed: string;
  rewards_redeemed: string;
  chain_pending: string;
  chain_failed: string;
  chain_confirmed: string;
}

@Injectable()
export class MerchantService {
  constructor(
    private readonly campaigns: CampaignRepository,
    private readonly memberships: MembershipRepository,
    private readonly ledger: LedgerService,
  ) {}

  async overview(
    businessId: string,
    campaignId?: string,
  ): Promise<MerchantOverview> {
    if (campaignId !== undefined && !isUuid(campaignId))
      return this.emptyOverview();
    const scope = campaignId ?? null;

    const [customerRow]: { count: string }[] = await this.memberships.query(
      `SELECT COUNT(DISTINCT m.customer_id) AS count
       FROM memberships m JOIN campaigns c ON c.id = m.campaign_id
       WHERE c.business_id = $1 AND ($2::uuid IS NULL OR c.id = $2::uuid)`,
      [businessId, scope],
    );

    // "Issued" excludes earns that FAILED before failed checkpoints requeued
    // their events. "Failed" counts events waiting again after a failed
    // checkpoint; "pending" counts the rest in flight, so the two don't overlap.
    const [row]: OverviewRow[] = await this.memberships.query(
      `SELECT
         COALESCE(SUM(CASE WHEN e.type = $3 AND ct.status <> $5 THEN e.points_delta ELSE 0 END), 0) AS points_issued,
         COALESCE(SUM(CASE WHEN e.type = $4 THEN -e.points_delta ELSE 0 END), 0) AS points_redeemed,
         COUNT(*) FILTER (WHERE e.type = $4) AS rewards_redeemed,
         COUNT(*) FILTER (WHERE ct.status IN ($6, $7) AND ct.error_code IS NULL) AS chain_pending,
         COUNT(*) FILTER (WHERE ct.status = $5 OR (ct.status IN ($6, $7) AND ct.error_code IS NOT NULL)) AS chain_failed,
         COUNT(*) FILTER (WHERE ct.status = $8) AS chain_confirmed
       FROM loyalty_events e
       JOIN chain_transactions ct ON ct.loyalty_event_id = e.id
       WHERE e.business_id = $1 AND ($2::uuid IS NULL OR e.campaign_id = $2::uuid)`,
      [
        businessId,
        scope,
        EventType.EARN,
        EventType.REDEEM,
        ChainStatus.FAILED,
        ChainStatus.NOT_SUBMITTED,
        ChainStatus.PENDING,
        ChainStatus.CONFIRMED,
      ],
    );

    const activeCampaigns = await this.campaigns.countBy({
      businessId,
      status: CampaignStatus.ACTIVE,
      ...(campaignId ? { id: campaignId } : {}),
    });
    const { items } = await this.ledger.findEvents(
      { businessId, campaignId },
      OVERVIEW_RECENT_EVENTS_LIMIT,
    );

    const pointsIssued = Number(row.points_issued);
    const pointsRedeemed = Number(row.points_redeemed);
    return {
      customerCount: Number(customerRow.count),
      pointsIssued,
      pointsRedeemed,
      pointsOutstanding: pointsIssued - pointsRedeemed,
      rewardsRedeemed: Number(row.rewards_redeemed),
      activeCampaigns,
      chain: {
        pending: Number(row.chain_pending),
        failed: Number(row.chain_failed),
        confirmed: Number(row.chain_confirmed),
      },
      recentEvents: items.map(presentEvent),
    };
  }

  async customers(
    businessId: string,
    limit: number,
    campaignId?: string,
    cursor?: string,
  ): Promise<Page<MemberListItem>> {
    const empty = { items: [], nextCursor: null };
    if (campaignId !== undefined && !isUuid(campaignId)) return empty;
    const decoded = decodeCursor(cursor);
    if (decoded && 'invalid' in decoded) return empty;

    const qb = this.memberships
      .createQueryBuilder('m')
      .innerJoinAndSelect('m.campaign', 'c')
      .innerJoinAndSelect('m.customer', 'cu')
      .where('c.businessId = :businessId', { businessId });
    if (campaignId) qb.andWhere('c.id = :campaignId', { campaignId });
    if (decoded) {
      qb.andWhere(
        '(m.joinedAt, m.id) < (SELECT a.joined_at, a.id FROM memberships a WHERE a.id = :cursorId)',
        { cursorId: decoded.id },
      );
    }
    const rows = await qb
      .orderBy('m.joinedAt', 'DESC')
      .addOrderBy('m.id', 'DESC')
      .take(limit + 1)
      .getMany();
    const page = rows.slice(0, limit);

    const ids = page.map((m) => m.id);
    const balances = await this.ledger.balances(ids);
    const activity = await this.lastActivity(ids);

    return {
      items: page.map((m) => ({
        customer: presentCustomer(m.customer!),
        membership: presentMembership(
          m,
          balances.get(m.id)!,
          m.campaign!.rewardThreshold,
        ),
        campaign: presentCampaignRef(m.campaign!),
        lastActivityAt: activity.get(m.id) ?? null,
      })),
      nextCursor:
        rows.length > limit ? encodeCursor(page[page.length - 1].id) : null,
    };
  }

  private async lastActivity(
    membershipIds: string[],
  ): Promise<Map<string, string>> {
    if (membershipIds.length === 0) return new Map();
    const rows: { membership_id: string; last: Date }[] =
      await this.memberships.query(
        `SELECT membership_id, MAX(created_at) AS last FROM loyalty_events
       WHERE membership_id = ANY($1::uuid[]) GROUP BY membership_id`,
        [membershipIds],
      );
    return new Map(
      rows.map((r) => [r.membership_id, new Date(r.last).toISOString()]),
    );
  }

  private emptyOverview(): MerchantOverview {
    return {
      customerCount: 0,
      pointsIssued: 0,
      pointsRedeemed: 0,
      pointsOutstanding: 0,
      rewardsRedeemed: 0,
      activeCampaigns: 0,
      chain: { pending: 0, failed: 0, confirmed: 0 },
      recentEvents: [],
    };
  }
}
