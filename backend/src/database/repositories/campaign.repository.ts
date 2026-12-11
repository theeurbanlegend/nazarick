import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { Campaign } from '../entities';

@Injectable()
export class CampaignRepository extends Repository<Campaign> {
  constructor(dataSource: DataSource) {
    super(Campaign, dataSource.createEntityManager());
  }
}
