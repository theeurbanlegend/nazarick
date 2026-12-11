import { Injectable } from '@nestjs/common';
import { CUSTOMER_RECENT_EVENTS_LIMIT } from '../../common/constants';
import { unauthenticated } from '../../common/errors/app.exception';
import { CustomerLoyalty } from '../../common/presenters/api-types';
import {
  presentCustomer,
  presentEvent,
  presentMembership,
  presentPublicCampaign,
} from '../../common/presenters/presenters';
import {
  CustomerRepository,
  MembershipRepository,
} from '../../database/repositories';
import { LedgerService } from '../ledger/ledger.service';

@Injectable()
export class CustomerService {
  constructor(
    private readonly customers: CustomerRepository,
    private readonly memberships: MembershipRepository,
    private readonly ledger: LedgerService,
  ) {}

  async loyalty(customerId: string): Promise<CustomerLoyalty> {
    const customer = await this.customers.findOneBy({ id: customerId });
    if (!customer) throw unauthenticated();
    const memberships = await this.memberships.find({
      where: { customerId },
      relations: { campaign: { business: true } },
      order: { joinedAt: 'DESC', id: 'DESC' },
    });
    const balances = await this.ledger.balances(memberships.map((m) => m.id));
    const { items } = await this.ledger.findEvents(
      { customerId },
      CUSTOMER_RECENT_EVENTS_LIMIT,
    );
    return {
      customer: presentCustomer(customer),
      memberships: memberships.map((m) => ({
        membership: presentMembership(
          m,
          balances.get(m.id)!,
          m.campaign!.rewardThreshold,
        ),
        campaign: presentPublicCampaign(m.campaign!, m.campaign!.business!),
      })),
      recentEvents: items.map(presentEvent),
    };
  }
}
