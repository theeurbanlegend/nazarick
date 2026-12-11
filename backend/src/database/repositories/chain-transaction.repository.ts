import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { ChainTransaction } from '../entities';

@Injectable()
export class ChainTransactionRepository extends Repository<ChainTransaction> {
  constructor(dataSource: DataSource) {
    super(ChainTransaction, dataSource.createEntityManager());
  }
}
