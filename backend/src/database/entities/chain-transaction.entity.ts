import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ChainStatus, Network } from '../../common/types/enums';
import { ChainBatch } from './chain-batch.entity';
import { Checkpoint } from './checkpoint.entity';
import { LoyaltyEvent } from './loyalty-event.entity';

/** One event's view of its chain status: it mirrors the batch (or checkpoint) that carries the event. */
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

  /** Null while the event waits for the next checkpoint. */
  @Column({ type: 'uuid', nullable: true })
  @Index()
  checkpointId!: string | null;

  @ManyToOne(() => Checkpoint, (cp) => cp.chainTransactions, {
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'checkpoint_id' })
  checkpoint?: Checkpoint;

  /** Null while the event waits for a batch, and for an event that needed no transaction. */
  @Column({ type: 'uuid', nullable: true })
  @Index()
  batchId!: string | null;

  @ManyToOne(() => ChainBatch, (batch) => batch.chainTransactions, {
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'batch_id' })
  batch?: ChainBatch;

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

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
