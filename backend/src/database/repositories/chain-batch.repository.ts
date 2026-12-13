import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { ChainBatch } from '../entities';

@Injectable()
export class ChainBatchRepository extends Repository<ChainBatch> {
  constructor(dataSource: DataSource) {
    super(ChainBatch, dataSource.createEntityManager());
  }
}
