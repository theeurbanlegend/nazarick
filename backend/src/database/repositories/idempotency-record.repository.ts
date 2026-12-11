import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { IdempotencyRecord } from '../entities';

@Injectable()
export class IdempotencyRecordRepository extends Repository<IdempotencyRecord> {
  constructor(dataSource: DataSource) {
    super(IdempotencyRecord, dataSource.createEntityManager());
  }
}
