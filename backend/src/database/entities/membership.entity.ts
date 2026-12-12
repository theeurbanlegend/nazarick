import {
  CreateDateColumn,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Campaign } from './campaign.entity';
import { Customer } from './customer.entity';

@Entity('memberships')
@Unique(['campaignId', 'customerId'])
export class Membership {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  @Index()
  campaignId!: string;

  @ManyToOne(() => Campaign, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'campaign_id' })
  campaign?: Campaign;

  @Column({ type: 'uuid' })
  @Index()
  customerId!: string;

  @ManyToOne(() => Customer, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'customer_id' })
  customer?: Customer;

  @CreateDateColumn({ type: 'timestamptz' })
  joinedAt!: Date;

  /** The batch that creates this membership's on-chain position, or the first to carry it. */
  @Column({ type: 'uuid', nullable: true })
  positionBatchId!: string | null;

  /** When the position was confirmed on-chain. Until then the membership waits for a batch. */
  @Column({ type: 'timestamptz', nullable: true })
  positionConfirmedAt!: Date | null;
}
