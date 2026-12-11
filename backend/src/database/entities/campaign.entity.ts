import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { CampaignStatus, EarningRuleType } from '../../common/types/enums';
import { Business } from './business.entity';

@Entity('campaigns')
export class Campaign {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  @Index()
  businessId!: string;

  @ManyToOne(() => Business, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'business_id' })
  business?: Business;

  @Column({ type: 'varchar', length: 80 })
  name!: string;

  @Column({
    type: 'enum',
    enum: EarningRuleType,
    enumName: 'earning_rule_type',
  })
  earningRuleType!: EarningRuleType;

  @Column({ type: 'int' })
  earningRuleValue!: number;

  @Column({ type: 'int' })
  rewardThreshold!: number;

  @Column({ type: 'varchar', length: 140 })
  rewardDescription!: string;

  @Column({ type: 'text', nullable: true })
  terms!: string | null;

  @Column({
    type: 'enum',
    enum: CampaignStatus,
    enumName: 'campaign_status',
    default: CampaignStatus.ACTIVE,
  })
  status!: CampaignStatus;

  @Column({ type: 'varchar', length: 32, unique: true })
  joinCode!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
