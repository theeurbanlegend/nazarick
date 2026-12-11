import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { Checkpoint } from '../entities';

@Injectable()
export class CheckpointRepository extends Repository<Checkpoint> {
  constructor(dataSource: DataSource) {
    super(Checkpoint, dataSource.createEntityManager());
  }
}
