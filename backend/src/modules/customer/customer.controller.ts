import { Controller, Get, Param } from '@nestjs/common';
import {
  CurrentCustomer,
  CustomerAuth,
} from '../../common/decorators/auth.decorators';
import {
  BalanceProof,
  CustomerLoyalty,
  TokenHolding,
} from '../../common/presenters/api-types';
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

  @Get('me/memberships/:membershipId/holding')
  getTokenHolding(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Param('membershipId') membershipId: string,
  ): Promise<TokenHolding> {
    return this.customers.tokenHolding(customer.customerId, membershipId);
  }

  @Get('me/memberships/:membershipId/proof')
  getBalanceProof(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Param('membershipId') membershipId: string,
  ): Promise<BalanceProof> {
    return this.customers.balanceProof(customer.customerId, membershipId);
  }
}
