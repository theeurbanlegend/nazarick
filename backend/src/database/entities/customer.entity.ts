import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { ContactType } from '../../common/types/enums';

@Entity('customers')
@Unique(['contactType', 'contactValue'])
export class Customer {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 40 })
  displayName!: string;

  @Column({ type: 'enum', enum: ContactType, enumName: 'contact_type' })
  contactType!: ContactType;

  @Column({ type: 'varchar', length: 254 })
  contactValue!: string;

  @Column({ type: 'varchar', length: 16, unique: true })
  customerCode!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
