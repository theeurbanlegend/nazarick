import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ChainStatus, Network } from '../../common/types/enums';
import { LoyaltyEvent } from './loyalty-event.entity';

@Entity('chain_transactions')
export class ChainTransaction {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  loyaltyEventId!: string;

  @OneToOne(() => LoyaltyEvent, (event) => event.chainTransaction, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'loyalty_event_id' })
  loyaltyEvent?: LoyaltyEvent;

  @Column({ type: 'enum', enum: Network, enumName: 'network' })
  network!: Network;

  @Column({
    type: 'enum',
    enum: ChainStatus,
    enumName: 'chain_status',
    default: ChainStatus.NOT_SUBMITTED,
  })
  @Index()
  status!: ChainStatus;

  @Column({ type: 'varchar', length: 64, nullable: true })
  txHash!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  submittedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  confirmedAt!: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  errorCode!: string | null;

  @Column({ type: 'text', nullable: true })
  txCbor!: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  builtTxHash!: string | null;

  @Column({ type: 'int', default: 0 })
  submitAttempts!: number;

  @Column({ type: 'timestamptz', nullable: true })
  lastAttemptAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
