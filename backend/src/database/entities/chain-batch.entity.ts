import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ChainStatus, Network } from '../../common/types/enums';
import { ChainTransaction } from './chain-transaction.entity';

/**
 * One batch transaction of the points token (cardano/spec/loyalty-points.md
 * §4.1): the positions it creates and the points it mints and burns for the
 * events assigned to it. A batch is built once and never rebuilt: when its
 * transaction can no longer land it becomes FAILED and its events go back in
 * the queue. The migration allows at most one batch in flight.
 */
@Entity('chain_batches')
@Index('UQ_chain_batches_one_in_flight', { synchronize: false })
export class ChainBatch {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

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

  /** Positions created or changed by the transaction. */
  @Column({ type: 'int' })
  actions!: number;

  /** Null once submitting has stopped and only the outcome is awaited. */
  @Column({ type: 'text', nullable: true })
  txCbor!: string | null;

  @Column({ type: 'varchar', length: 64 })
  builtTxHash!: string;

  /** End of the transaction's validity: after it, the chain can no longer accept it. */
  @Column({ type: 'timestamptz' })
  expiresAt!: Date;

  /** Set once the chain has taken the transaction. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  txHash!: string | null;

  @Column({ type: 'int', default: 0 })
  submitAttempts!: number;

  @Column({ type: 'timestamptz', nullable: true })
  lastAttemptAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  submittedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  confirmedAt!: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  errorCode!: string | null;

  @OneToMany(() => ChainTransaction, (tx) => tx.batch)
  chainTransactions?: ChainTransaction[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
