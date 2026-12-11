import { Injectable } from '@nestjs/common';
import { notFound } from '../../common/errors/app.exception';
import {
  AdminMerchant,
  LoyaltyEvent,
  Page,
} from '../../common/presenters/api-types';
import {
  presentBusiness,
  presentEvent,
} from '../../common/presenters/presenters';
import { ChainStatus, MerchantStatus } from '../../common/types/enums';
import { decodeCursor, encodeCursor, isUuid } from '../../common/util/cursor';
import { Business } from '../../database/entities';
import {
  BusinessRepository,
  CampaignRepository,
} from '../../database/repositories';
import { LedgerService } from '../ledger/ledger.service';

@Injectable()
export class AdminService {
  constructor(
    private readonly businesses: BusinessRepository,
    private readonly campaigns: CampaignRepository,
    private readonly ledger: LedgerService,
  ) {}

  async listMerchants(
    limit: number,
    cursor?: string,
  ): Promise<Page<AdminMerchant>> {
    const decoded = decodeCursor(cursor);
    if (decoded && 'invalid' in decoded) return { items: [], nextCursor: null };
    const qb = this.businesses
      .createQueryBuilder('b')
      .innerJoinAndSelect('b.owner', 'u');
    if (decoded) {
      qb.where(
        '(b.createdAt, b.id) < (SELECT a.created_at, a.id FROM businesses a WHERE a.id = :cursorId)',
        { cursorId: decoded.id },
      );
    }
    const rows = await qb
      .orderBy('b.createdAt', 'DESC')
      .addOrderBy('b.id', 'DESC')
      .take(limit + 1)
      .getMany();
    const page = rows.slice(0, limit);
    const counts = await this.campaignCounts(page.map((b) => b.id));
    return {
      items: page.map((b) => this.present(b, counts.get(b.id) ?? 0)),
      nextCursor:
        rows.length > limit ? encodeCursor(page[page.length - 1].id) : null,
    };
  }

  async updateMerchantStatus(
    businessId: string,
    status: MerchantStatus,
  ): Promise<AdminMerchant> {
    if (!isUuid(businessId)) throw notFound('Merchant');
    const business = await this.businesses.findOne({
      where: { id: businessId },
      relations: { owner: true },
    });
    if (!business) throw notFound('Merchant');
    business.status = status;
    await this.businesses.update({ id: business.id }, { status });
    const counts = await this.campaignCounts([business.id]);
    return this.present(business, counts.get(business.id) ?? 0);
  }

  async listChainFailures(
    limit: number,
    cursor?: string,
  ): Promise<Page<LoyaltyEvent>> {
    const { items, nextCursor } = await this.ledger.findEvents(
      { chainStatus: ChainStatus.FAILED },
      limit,
      cursor,
    );
    return { items: items.map(presentEvent), nextCursor };
  }

  private present(business: Business, campaignCount: number): AdminMerchant {
    return {
      id: business.id,
      ownerEmail: business.owner!.email,
      business: presentBusiness(business),
      status: business.status,
      campaignCount,
      createdAt: business.createdAt.toISOString(),
    };
  }

  private async campaignCounts(
    businessIds: string[],
  ): Promise<Map<string, number>> {
    if (businessIds.length === 0) return new Map();
    const rows: { business_id: string; count: string }[] =
      await this.campaigns.query(
        `SELECT business_id, COUNT(*) AS count FROM campaigns
       WHERE business_id = ANY($1::uuid[]) GROUP BY business_id`,
        [businessIds],
      );
    return new Map(rows.map((r) => [r.business_id, Number(r.count)]));
  }
}
