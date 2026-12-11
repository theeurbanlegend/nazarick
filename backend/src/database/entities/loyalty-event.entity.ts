import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { EventType } from '../../common/types/enums';
import { Business } from './business.entity';
import { Campaign } from './campaign.entity';
import { ChainTransaction } from './chain-transaction.entity';
import { Customer } from './customer.entity';
import { Membership } from './membership.entity';
import { User } from './user.entity';

@Entity('loyalty_events')
@Index(['businessId', 'createdAt'])
export class LoyaltyEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  @Index()
  membershipId!: string;

  @ManyToOne(() => Membership, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'membership_id' })
  membership?: Membership;

  @Column({ type: 'uuid' })
  @Index()
  campaignId!: string;

  @ManyToOne(() => Campaign, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'campaign_id' })
  campaign?: Campaign;

  @Column({ type: 'uuid' })
  @Index()
  businessId!: string;

  @ManyToOne(() => Business, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'business_id' })
  business?: Business;

  @Column({ type: 'uuid' })
  @Index()
  customerId!: string;

  @ManyToOne(() => Customer, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'customer_id' })
  customer?: Customer;

  @Column({ type: 'enum', enum: EventType, enumName: 'event_type' })
  type!: EventType;

  @Column({ type: 'int' })
  pointsDelta!: number;

  @Column({ type: 'int', nullable: true })
  purchaseAmountKes!: number | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  purchaseReference!: string | null;

  @Column({ type: 'uuid' })
  @Index()
  actorUserId!: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'actor_user_id' })
  actor?: User;

  @OneToOne(() => ChainTransaction, (tx) => tx.loyaltyEvent)
  chainTransaction?: ChainTransaction;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
