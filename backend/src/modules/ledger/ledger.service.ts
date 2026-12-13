import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { ChainStatus, EventType } from '../../common/types/enums';
import { EventView } from '../../common/presenters/presenters';
import { decodeCursor, encodeCursor, isUuid } from '../../common/util/cursor';
import { LoyaltyEvent } from '../../database/entities';
import { LoyaltyEventRepository } from '../../database/repositories';
import type { BalanceEntry } from 'nazarick-off-chain/ledger';
import { Balance, EMPTY_BALANCE } from './balance';

export interface EventFilter {
  businessId?: string;
  customerId?: string;
  campaignId?: string;
  membershipId?: string;
  eventId?: string;
  chainStatus?: ChainStatus;
  /** Events whose chain submission failed and that have not confirmed since. */
  chainFailed?: boolean;
}

interface BalanceRow {
  membership_id: string;
  spendable: string;
  pending: string;
}

@Injectable()
export class LedgerService {
  constructor(private readonly events: LoyaltyEventRepository) {}

  // Decision (b): earned points are spendable only once their chain tx is CONFIRMED;
  // redemptions count immediately whatever their chain status; FAILED earns count nowhere.
  async balances(
    membershipIds: string[],
    manager: EntityManager = this.events.manager,
  ): Promise<Map<string, Balance>> {
    const result = new Map<string, Balance>();
    if (membershipIds.length === 0) return result;
    const rows: BalanceRow[] = await manager.query(
      `SELECT e.membership_id,
         COALESCE(SUM(CASE
           WHEN e.type = $2 AND ct.status = $3 THEN e.points_delta
           WHEN e.type <> $2 THEN e.points_delta
           ELSE 0 END), 0) AS spendable,
         COALESCE(SUM(CASE
           WHEN e.type = $2 AND ct.status IN ($4, $5) THEN e.points_delta
           ELSE 0 END), 0) AS pending
       FROM loyalty_events e
       LEFT JOIN chain_transactions ct ON ct.loyalty_event_id = e.id
       WHERE e.membership_id = ANY($1::uuid[])
       GROUP BY e.membership_id`,
      [
        membershipIds,
        EventType.EARN,
        ChainStatus.CONFIRMED,
        ChainStatus.NOT_SUBMITTED,
        ChainStatus.PENDING,
      ],
    );
    for (const row of rows) {
      result.set(row.membership_id, {
        spendable: Number(row.spendable),
        pending: Number(row.pending),
      });
    }
    for (const id of membershipIds) {
      if (!result.has(id)) result.set(id, { ...EMPTY_BALANCE });
    }
    return result;
  }

  async balance(
    membershipId: string,
    manager?: EntityManager,
  ): Promise<Balance> {
    const map = await this.balances([membershipId], manager);
    return map.get(membershipId) ?? { ...EMPTY_BALANCE };
  }

  /** What the chain should hold for a membership: the sum of its CONFIRMED events. */
  async confirmedBalance(membershipId: string): Promise<number> {
    const [row]: { balance: string }[] = await this.events.manager.query(
      `SELECT COALESCE(SUM(e.points_delta), 0) AS balance
       FROM loyalty_events e
       JOIN chain_transactions ct ON ct.loyalty_event_id = e.id
       WHERE e.membership_id = $1 AND ct.status = $2`,
      [membershipId, ChainStatus.CONFIRMED],
    );
    return Number(row.balance);
  }

  /**
   * Balances as checkpoint `epoch` commits them: every event confirmed at or
   * before it (and confirmed events that predate checkpoints), plus, while a
   * checkpoint is being built, the events assigned to it. The same inputs
   * always give the same balances, which is what lets a proof be rebuilt later.
   */
  async checkpointBalances(
    epoch: number,
    buildingCheckpointId: string | null,
    manager: EntityManager = this.events.manager,
  ): Promise<BalanceEntry[]> {
    const rows: {
      business_id: string;
      membership_id: string;
      balance: string;
    }[] = await manager.query(
      `SELECT e.business_id, e.membership_id, SUM(e.points_delta) AS balance
       FROM loyalty_events e
       JOIN chain_transactions ct ON ct.loyalty_event_id = e.id
       LEFT JOIN checkpoints cp ON cp.id = ct.checkpoint_id
       WHERE (ct.status = $1 AND (cp.id IS NULL OR cp.epoch <= $2))
          OR ct.checkpoint_id = $3
       GROUP BY e.business_id, e.membership_id`,
      [ChainStatus.CONFIRMED, epoch, buildingCheckpointId],
    );
    return rows.map((r) => ({
      businessId: r.business_id,
      membershipId: r.membership_id,
      balance: Number(r.balance),
    }));
  }

  async findEvent(filter: EventFilter): Promise<EventView | null> {
    const { items } = await this.findEvents(filter, 1);
    return items[0] ?? null;
  }

  async findEvents(
    filter: EventFilter,
    limit: number,
    cursor?: string,
  ): Promise<{ items: EventView[]; nextCursor: string | null }> {
    const empty = { items: [], nextCursor: null };
    const ids = [
      filter.eventId,
      filter.businessId,
      filter.customerId,
      filter.campaignId,
      filter.membershipId,
    ];
    if (ids.some((id) => id !== undefined && !isUuid(id))) return empty;
    const decoded = decodeCursor(cursor);
    if (decoded && 'invalid' in decoded) return empty;

    const qb = this.events
      .createQueryBuilder('e')
      .innerJoinAndSelect('e.chainTransaction', 'ct')
      .innerJoinAndSelect('e.customer', 'c');

    if (filter.eventId) qb.andWhere('e.id = :eventId', filter);
    if (filter.businessId) qb.andWhere('e.businessId = :businessId', filter);
    if (filter.customerId) qb.andWhere('e.customerId = :customerId', filter);
    if (filter.campaignId) qb.andWhere('e.campaignId = :campaignId', filter);
    if (filter.membershipId) {
      qb.andWhere('e.membershipId = :membershipId', filter);
    }
    if (filter.chainStatus) qb.andWhere('ct.status = :chainStatus', filter);
    if (filter.chainFailed) {
      qb.andWhere('ct.errorCode IS NOT NULL').andWhere(
        'ct.status <> :confirmed',
        { confirmed: ChainStatus.CONFIRMED },
      );
    }
    if (decoded) {
      qb.andWhere(
        '(e.createdAt, e.id) < (SELECT a.created_at, a.id FROM loyalty_events a WHERE a.id = :cursorId)',
        { cursorId: decoded.id },
      );
    }

    const rows = await qb
      .orderBy('e.createdAt', 'DESC')
      .addOrderBy('e.id', 'DESC')
      .take(limit + 1)
      .getMany();

    const page = rows.slice(0, limit);
    return {
      items: page.map((event) => this.toView(event)),
      nextCursor:
        rows.length > limit ? encodeCursor(page[page.length - 1].id) : null,
    };
  }

  private toView(event: LoyaltyEvent): EventView {
    return {
      event,
      chainTx: event.chainTransaction!,
      customerDisplayName: event.customer!.displayName,
    };
  }
}
