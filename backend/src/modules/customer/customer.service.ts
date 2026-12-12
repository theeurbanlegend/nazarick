import { Inject, Injectable } from '@nestjs/common';
import type { ChainAnchor } from '../../common/clients/chain/chain-anchor.interface';
import {
  CHAIN_ANCHOR,
  CUSTOMER_RECENT_EVENTS_LIMIT,
  EXPLORER_TX_URLS,
} from '../../common/constants';
import { notFound, unauthenticated } from '../../common/errors/app.exception';
import {
  BalanceProof,
  CustomerLoyalty,
  TokenHolding,
} from '../../common/presenters/api-types';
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
import { isUuid } from '../../common/util/cursor';
import { AppConfig } from '../../config/app-config.service';
import { CheckpointProofService } from '../chain/checkpoint-proof.service';
import { PositionKeys } from '../chain/position-keys';
import { LedgerService } from '../ledger/ledger.service';

@Injectable()
export class CustomerService {
  constructor(
    private readonly customers: CustomerRepository,
    private readonly memberships: MembershipRepository,
    private readonly ledger: LedgerService,
    private readonly proofs: CheckpointProofService,
    private readonly keys: PositionKeys,
    private readonly config: AppConfig,
    @Inject(CHAIN_ANCHOR) private readonly anchor: ChainAnchor,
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

  async tokenHolding(
    customerId: string,
    membershipId: string,
  ): Promise<TokenHolding> {
    if (!isUuid(membershipId)) throw notFound('Membership');
    const membership = await this.memberships.findOneBy({
      id: membershipId,
      customerId,
    });
    if (!membership) throw notFound('Membership');
    if (!membership.positionConfirmedAt) throw notFound('Token holding');
    const key = this.keys.of(membership);
    const [holding, policyId, confirmedBalance] = await Promise.all([
      this.anchor.readHolding(key.owner, key.campaignTag),
      this.anchor.pointsPolicyId(),
      this.ledger.confirmedBalance(membership.id),
    ]);
    if (!holding) throw notFound('Token holding');
    const network = this.config.get('CARDANO_NETWORK');
    const explorerBase = EXPLORER_TX_URLS[network] ?? null;
    const quantity = Number(holding.points);
    return {
      membershipId: membership.id,
      network,
      policyId,
      assetName: key.campaignTag,
      quantity,
      // The position is found by its membership unit.
      membershipToken: true,
      positionAddress: holding.address,
      utxoRef: `${holding.txHash}#${holding.outputIndex}`,
      explorerUrl: explorerBase ? `${explorerBase}${holding.txHash}` : null,
      confirmedBalance,
      matchesLedger: quantity === confirmedBalance,
      asOf: new Date().toISOString(),
    };
  }

  async balanceProof(
    customerId: string,
    membershipId: string,
  ): Promise<BalanceProof> {
    if (!isUuid(membershipId)) throw notFound('Membership');
    const membership = await this.memberships.findOne({
      where: { id: membershipId, customerId },
      relations: { campaign: true },
    });
    if (!membership?.campaign) throw notFound('Membership');
    const proof = await this.proofs.prove(
      membership.campaign.businessId,
      membership.id,
    );
    if (!proof) throw notFound('Confirmed balance proof');
    return proof;
  }
}
