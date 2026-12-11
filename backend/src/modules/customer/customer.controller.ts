import { Controller, Get } from '@nestjs/common';
import {
  CurrentCustomer,
  CustomerAuth,
} from '../../common/decorators/auth.decorators';
import { CustomerLoyalty } from '../../common/presenters/api-types';
import { CustomerPrincipal } from '../../common/types/auth';
import { CustomerService } from './customer.service';

@CustomerAuth()
@Controller('customer')
export class CustomerController {
  constructor(private readonly customers: CustomerService) {}

  @Get('me')
  getCustomerLoyalty(
    @CurrentCustomer() customer: CustomerPrincipal,
  ): Promise<CustomerLoyalty> {
    return this.customers.loyalty(customer.customerId);
  }
}
