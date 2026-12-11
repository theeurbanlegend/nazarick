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
 * One commitment of the whole ledger to Cardano (cardano/spec/ledger-checkpoints.md).
 * A checkpoint that gives up becomes FAILED and frees its epoch for the next
 * one, so epochs are unique only among checkpoints that have not failed; the
 * migration also allows at most one checkpoint in flight.
 */
@Entity('checkpoints')
@Index('UQ_checkpoints_live_epoch', ['epoch'], {
  unique: true,
  where: `"status" <> 'FAILED'`,
})
@Index('UQ_checkpoints_one_in_flight', { synchronize: false })
export class Checkpoint {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'int' })
  epoch!: number;

  @Column({ type: 'varchar', length: 64 })
  prevHeaderHash!: string;

  @Column({ type: 'varchar', length: 64 })
  stateRoot!: string;

  @Column({ type: 'varchar', length: 64 })
  eventsRoot!: string;

  @Column({ type: 'varchar', length: 64 })
  attestationsRoot!: string;

  /** The header's posted_at (POSIX ms), refreshed whenever the transaction is rebuilt. */
  @Column({
    type: 'bigint',
    transformer: { to: (v: number) => v, from: Number },
  })
  postedAt!: number;

  @Column({ type: 'boolean', default: false })
  express!: boolean;

  /**
   * Found on the chain rather than posted from this database: the chain was
   * ahead (a lost or restored database, or a new instance on an existing
   * ledger). It carries no events here, so its state root cannot be rebuilt
   * and no proof is served against it.
   */
  @Column({ type: 'boolean', default: false })
  adopted!: boolean;

  /** The shops whose redemptions asked for this checkpoint early (their monthly allowance). */
  @Column({ type: 'uuid', array: true, default: () => "'{}'" })
  expressBusinessIds!: string[];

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

  @Column({ type: 'text', nullable: true })
  txCbor!: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  builtTxHash!: string | null;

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

  @OneToMany(() => ChainTransaction, (tx) => tx.checkpoint)
  chainTransactions?: ChainTransaction[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
