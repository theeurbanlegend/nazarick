import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { Customer } from '../entities';

@Injectable()
export class CustomerRepository extends Repository<Customer> {
  constructor(dataSource: DataSource) {
    super(Customer, dataSource.createEntityManager());
  }
}
