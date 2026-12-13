import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { DataSource, EntityManager, In } from 'typeorm';
import {
  BCRYPT_ROUNDS,
  CHAIN_ANCHOR_ADAPTERS,
  SEED,
  SEED_FIXTURE_DEFAULT_PATH,
} from '../../common/constants';
import {
  ChainStatus,
  EarningRuleType,
  EventType,
  UserRole,
} from '../../common/types/enums';
import { normalizeContact } from '../../common/util/contact';
import {
  Business,
  Campaign,
  ChainTransaction,
  Customer,
  LoyaltyEvent,
  Membership,
  Redemption,
  User,
} from '../../database/entities';
import { AppConfig } from '../../config/app-config.service';
import { LedgerAnchoring } from '../chain/ledger-anchoring';
import { loadSeedFixture, SeedFixture } from './seed-fixture';

export interface SeedResult {
  merchantEmail: string;
  merchantPassword: string;
  joinCodes: string[];
  customers: {
    displayName: string;
    contact: { type: string; value: string };
    customerCode: string;
  }[];
}

@Injectable()
export class DevService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly anchoring: LedgerAnchoring,
    private readonly config: AppConfig,
  ) {}

  async seed(): Promise<SeedResult> {
    const fixture = loadSeedFixture(
      this.config.get('SEED_FIXTURE_PATH') ?? SEED_FIXTURE_DEFAULT_PATH,
    );
    const countryCode = this.config.get('DEFAULT_PHONE_COUNTRY_CODE');
    const recordsOnChain =
      this.config.get('CHAIN_ANCHOR') !== CHAIN_ANCHOR_ADAPTERS.FAKE;
    const contacts = fixture.customers.map((c) => ({
      ...c,
      normalized: normalizeContact(
        c.contact.type,
        c.contact.value,
        countryCode,
      ),
    }));
    const merchantHash = await bcrypt.hash(
      fixture.merchant.password,
      BCRYPT_ROUNDS,
    );
    const adminHash = fixture.admin
      ? await bcrypt.hash(fixture.admin.password, BCRYPT_ROUNDS)
      : null;

    const toAnchor = await this.dataSource.transaction(async (tx) => {
      await this.reset(
        tx,
        fixture,
        contacts.map((c) => c.normalized),
      );
      const now = Date.now();
      const at = (daysAgo: number, offsetMs = 0) =>
        new Date(now - daysAgo * SEED.DAY_MS + offsetMs);

      if (fixture.admin && adminHash) {
        await tx.save(
          tx.create(User, {
            email: fixture.admin.email,
            passwordHash: adminHash,
            role: UserRole.ADMIN,
          }),
        );
      }
      const owner = await tx.save(
        tx.create(User, {
          email: fixture.merchant.email,
          passwordHash: merchantHash,
          role: UserRole.MERCHANT_OWNER,
        }),
      );
      const business = await tx.save(
        tx.create(Business, {
          ownerUserId: owner.id,
          ...fixture.merchant.business,
          contactPhone: fixture.merchant.business.contactPhone ?? null,
          contactEmail: fixture.merchant.business.contactEmail ?? null,
          logoUrl: null,
        }),
      );

      const campaigns = new Map<string, Campaign>();
      for (const c of fixture.campaigns) {
        const created = at(c.daysAgo);
        campaigns.set(
          c.key,
          await tx.save(
            tx.create(Campaign, {
              businessId: business.id,
              name: c.name,
              earningRuleType: c.earningRule.type,
              earningRuleValue: c.earningRule.value,
              rewardThreshold: c.rewardThreshold,
              rewardDescription: c.rewardDescription,
              terms: c.terms,
              status: c.status,
              joinCode: c.joinCode,
              createdAt: created,
              updatedAt: created,
            }),
          ),
        );
      }

      const customers = new Map<string, Customer>();
      for (const c of contacts) {
        customers.set(
          c.key,
          await tx.save(
            tx.create(Customer, {
              displayName: c.displayName,
              contactType: c.contact.type,
              contactValue: c.normalized,
              customerCode: c.customerCode,
            }),
          ),
        );
      }

      const pendingTxIds: string[] = [];
      for (const m of fixture.memberships) {
        const campaign = campaigns.get(m.campaign)!;
        const customer = customers.get(m.customer)!;
        const membership = await tx.save(
          tx.create(Membership, {
            campaignId: campaign.id,
            customerId: customer.id,
            joinedAt: at(m.daysAgo),
          }),
        );
        let index = 0;
        for (const entry of m.history) {
          const createdAt = at(entry.daysAgo, ++index * SEED.EVENT_SPACING_MS);
          const pointsDelta =
            entry.type === EventType.REDEEM
              ? -campaign.rewardThreshold
              : campaign.earningRuleType === EarningRuleType.PER_VISIT
                ? campaign.earningRuleValue
                : Math.floor(
                    (entry.purchaseAmountKes ?? 0) / campaign.earningRuleValue,
                  );
          const event = await tx.save(
            tx.create(LoyaltyEvent, {
              membershipId: membership.id,
              campaignId: campaign.id,
              businessId: business.id,
              customerId: customer.id,
              type: entry.type,
              pointsDelta,
              purchaseAmountKes: entry.purchaseAmountKes ?? null,
              purchaseReference: null,
              actorUserId: owner.id,
              createdAt,
            }),
          );
          const chainTx = await tx.save(
            tx.create(
              ChainTransaction,
              entry.pending || recordsOnChain
                ? {
                    loyaltyEventId: event.id,
                    network: this.config.get('CARDANO_NETWORK'),
                    status: ChainStatus.NOT_SUBMITTED,
                  }
                : this.historicChainTx(event.id, createdAt),
            ),
          );
          if (entry.pending || recordsOnChain) pendingTxIds.push(chainTx.id);
          if (entry.type === EventType.REDEEM) {
            await tx.save(
              tx.create(Redemption, {
                membershipId: membership.id,
                campaignId: campaign.id,
                loyaltyEventId: event.id,
                rewardDescriptionSnapshot: campaign.rewardDescription,
                redeemedBy: owner.id,
                redeemedAt: createdAt,
              }),
            );
          }
        }
      }
      return pendingTxIds;
    });

    if (toAnchor.length > 0) await this.anchoring.commitNow();

    return {
      merchantEmail: fixture.merchant.email,
      merchantPassword: fixture.merchant.password,
      joinCodes: fixture.campaigns.map((c) => c.joinCode),
      customers: contacts.map((c) => ({
        displayName: c.displayName,
        contact: { type: c.contact.type, value: c.normalized },
        customerCode: c.customerCode,
      })),
    };
  }

  // On the fake chain, seeded past events carry a placeholder hash and are marked
  // confirmed. On a real chain they are queued instead, so the tokens exist.
  private historicChainTx(
    eventId: string,
    createdAt: Date,
  ): Partial<ChainTransaction> {
    return {
      loyaltyEventId: eventId,
      network: this.config.get('CARDANO_NETWORK'),
      status: ChainStatus.CONFIRMED,
      txHash: randomBytes(SEED.TX_HASH_BYTES).toString('hex'),
      submittedAt: new Date(createdAt.getTime() + SEED.SUBMIT_DELAY_MS),
      confirmedAt: new Date(createdAt.getTime() + SEED.CONFIRM_DELAY_MS),
    };
  }

  private async reset(
    tx: EntityManager,
    fixture: SeedFixture,
    contactValues: string[],
  ): Promise<void> {
    const emails = [fixture.merchant.email, fixture.admin?.email].filter(
      (e): e is string => Boolean(e),
    );
    const owners = await tx.findBy(User, { email: In(emails) });
    const businesses = owners.length
      ? await tx.findBy(Business, { ownerUserId: In(owners.map((u) => u.id)) })
      : [];
    if (businesses.length) {
      await tx.delete(LoyaltyEvent, {
        businessId: In(businesses.map((b) => b.id)),
      });
      await tx.delete(Business, { id: In(businesses.map((b) => b.id)) });
    }
    await tx.delete(Campaign, {
      joinCode: In(fixture.campaigns.map((c) => c.joinCode)),
    });
    await tx.delete(Customer, [
      { contactValue: In(contactValues) },
      { customerCode: In(fixture.customers.map((c) => c.customerCode)) },
    ]);
    if (owners.length)
      await tx.delete(User, { id: In(owners.map((u) => u.id)) });
  }
}
