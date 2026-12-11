import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import {
  AuthenticatedRequest,
  BusinessScopedPrincipal,
  CustomerPrincipal,
  MerchantPrincipal,
  Principal,
} from '../types/auth';

export enum AuthMode {
  PUBLIC = 'public',
  MERCHANT = 'merchant',
  CUSTOMER = 'customer',
  MERCHANT_OR_CUSTOMER = 'merchant-or-customer',
  ADMIN = 'admin',
}

export const AUTH_MODE_KEY = 'auth-mode';
export const REQUIRE_ACTIVE_MERCHANT_KEY = 'require-active-merchant';
export const ALLOW_NO_BUSINESS_KEY = 'allow-no-business';

export const Public = () => SetMetadata(AUTH_MODE_KEY, AuthMode.PUBLIC);
export const CustomerAuth = () => SetMetadata(AUTH_MODE_KEY, AuthMode.CUSTOMER);
export const MerchantOrCustomerAuth = () =>
  SetMetadata(AUTH_MODE_KEY, AuthMode.MERCHANT_OR_CUSTOMER);
export const AdminOnly = () => SetMetadata(AUTH_MODE_KEY, AuthMode.ADMIN);
export const RequireActiveMerchant = () =>
  SetMetadata(REQUIRE_ACTIVE_MERCHANT_KEY, true);
export const AllowNoBusiness = () => SetMetadata(ALLOW_NO_BUSINESS_KEY, true);

const principalOf = (ctx: ExecutionContext): Principal | undefined =>
  ctx.switchToHttp().getRequest<AuthenticatedRequest>().principal;

export const CurrentPrincipal = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => principalOf(ctx),
);

export const CurrentMerchant = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) =>
    principalOf(ctx) as MerchantPrincipal | BusinessScopedPrincipal,
);

export const CurrentCustomer = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => principalOf(ctx) as CustomerPrincipal,
);
