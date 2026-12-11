import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { LoyaltyEvent } from '../entities';

@Injectable()
export class LoyaltyEventRepository extends Repository<LoyaltyEvent> {
  constructor(dataSource: DataSource) {
    super(LoyaltyEvent, dataSource.createEntityManager());
  }
}
