import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { Redemption } from '../entities';

@Injectable()
export class RedemptionRepository extends Repository<Redemption> {
  constructor(dataSource: DataSource) {
    super(Redemption, dataSource.createEntityManager());
  }
}
