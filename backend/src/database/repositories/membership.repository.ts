import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { Membership } from '../entities';

@Injectable()
export class MembershipRepository extends Repository<Membership> {
  constructor(dataSource: DataSource) {
    super(Membership, dataSource.createEntityManager());
  }
}
