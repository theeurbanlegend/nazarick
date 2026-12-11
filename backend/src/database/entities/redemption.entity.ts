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
import { Campaign } from './campaign.entity';
import { LoyaltyEvent } from './loyalty-event.entity';
import { Membership } from './membership.entity';
import { User } from './user.entity';

@Entity('redemptions')
export class Redemption {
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
  loyaltyEventId!: string;

  @OneToOne(() => LoyaltyEvent, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'loyalty_event_id' })
  loyaltyEvent?: LoyaltyEvent;

  @Column({ type: 'varchar', length: 140 })
  rewardDescriptionSnapshot!: string;

  @Column({ type: 'uuid' })
  @Index()
  redeemedBy!: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'redeemed_by' })
  redeemer?: User;

  @CreateDateColumn({ type: 'timestamptz' })
  redeemedAt!: Date;
}
