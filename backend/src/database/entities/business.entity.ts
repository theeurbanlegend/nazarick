import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { BusinessCategory, MerchantStatus } from '../../common/types/enums';
import { User } from './user.entity';

@Entity('businesses')
export class Business {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ownerUserId!: string;

  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'owner_user_id' })
  owner?: User;

  @Column({ type: 'varchar', length: 80 })
  name!: string;

  @Column({
    type: 'enum',
    enum: BusinessCategory,
    enumName: 'business_category',
  })
  category!: BusinessCategory;

  @Column({ type: 'varchar', length: 120 })
  location!: string;

  @Column({ type: 'text', nullable: true })
  logoUrl!: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  contactPhone!: string | null;

  @Column({ type: 'varchar', length: 254, nullable: true })
  contactEmail!: string | null;

  @Column({
    type: 'enum',
    enum: MerchantStatus,
    enumName: 'merchant_status',
    default: MerchantStatus.ACTIVE,
  })
  status!: MerchantStatus;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
