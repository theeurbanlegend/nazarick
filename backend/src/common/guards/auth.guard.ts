import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AUTHORIZATION_HEADER,
  BEARER_PREFIX,
  CUSTOMER_TOKEN_HEADER,
  ERROR_CODES,
  TOKEN_TYPES,
} from '../constants';
import {
  ALLOW_NO_BUSINESS_KEY,
  AUTH_MODE_KEY,
  AuthMode,
  REQUIRE_ACTIVE_MERCHANT_KEY,
} from '../decorators/auth.decorators';
import { AppException, unauthenticated } from '../errors/app.exception';
import {
  AuthenticatedRequest,
  CustomerPrincipal,
  MerchantPrincipal,
} from '../types/auth';
import { MerchantStatus, UserRole } from '../types/enums';
import {
  BusinessRepository,
  CustomerRepository,
  UserRepository,
} from '../../database/repositories';
import { TokenService } from '../../modules/auth/token.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly users: UserRepository,
    private readonly businesses: BusinessRepository,
    private readonly customers: CustomerRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const mode =
      this.metadata<AuthMode>(AUTH_MODE_KEY, context) ?? AuthMode.MERCHANT;
    if (mode === AuthMode.PUBLIC) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const bearer = this.bearerToken(request);
    const customerToken = this.header(request, CUSTOMER_TOKEN_HEADER);

    if (mode === AuthMode.CUSTOMER) {
      request.principal = await this.authenticateCustomer(customerToken);
      return true;
    }

    if (mode === AuthMode.MERCHANT_OR_CUSTOMER && !bearer && customerToken) {
      request.principal = await this.authenticateCustomer(customerToken);
      return true;
    }

    const merchant = await this.authenticateMerchant(bearer);
    request.principal = merchant;

    if (mode === AuthMode.ADMIN) {
      if (merchant.role !== UserRole.ADMIN) throw this.forbidden();
      return true;
    }

    if (merchant.role === UserRole.ADMIN) {
      if (this.metadata<boolean>(ALLOW_NO_BUSINESS_KEY, context)) return true;
      throw this.forbidden();
    }

    if (!merchant.businessId) throw this.forbidden();
    // Only operations whose contract documents MERCHANT_SUSPENDED refuse a suspended merchant.
    if (this.metadata<boolean>(REQUIRE_ACTIVE_MERCHANT_KEY, context)) {
      await this.assertBusinessActive(merchant.businessId);
    }
    return true;
  }

  private async authenticateMerchant(
    token: string | undefined,
  ): Promise<MerchantPrincipal> {
    if (!token) throw unauthenticated();
    const claims = await this.tokens.verifyMerchant(token);
    if (!claims)
      throw unauthenticated('Your session has expired; sign in again');
    const user = await this.users.findOneBy({ id: claims.sub });
    if (!user) throw unauthenticated('Your session has expired; sign in again');
    const business = await this.businesses.findOneBy({ ownerUserId: user.id });
    return {
      kind: TOKEN_TYPES.MERCHANT,
      userId: user.id,
      role: user.role,
      businessId: business?.id ?? null,
    };
  }

  private async authenticateCustomer(
    token: string | undefined,
  ): Promise<CustomerPrincipal> {
    const message = 'Open your loyalty card from the link you joined with';
    if (!token) throw unauthenticated(message);
    const claims = await this.tokens.verifyCustomer(token);
    if (!claims) throw unauthenticated(message);
    const exists = await this.customers.existsBy({ id: claims.sub });
    if (!exists) throw unauthenticated(message);
    return { kind: TOKEN_TYPES.CUSTOMER, customerId: claims.sub };
  }

  private async assertBusinessActive(businessId: string): Promise<void> {
    const business = await this.businesses.findOneBy({ id: businessId });
    if (!business) throw this.forbidden();
    if (business.status === MerchantStatus.SUSPENDED) {
      throw new AppException(
        ERROR_CODES.MERCHANT_SUSPENDED,
        'This merchant account is suspended. Contact support to reactivate it.',
      );
    }
  }

  private forbidden(): AppException {
    return new AppException(
      ERROR_CODES.FORBIDDEN,
      'You are not allowed to do this',
    );
  }

  private bearerToken(request: AuthenticatedRequest): string | undefined {
    const value = this.header(request, AUTHORIZATION_HEADER);
    if (!value?.startsWith(BEARER_PREFIX)) return undefined;
    return value.slice(BEARER_PREFIX.length).trim() || undefined;
  }

  private header(
    request: AuthenticatedRequest,
    name: string,
  ): string | undefined {
    const value = request.headers[name];
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  }

  private metadata<T>(key: string, context: ExecutionContext): T | undefined {
    return this.reflector.getAllAndOverride<T>(key, [
      context.getHandler(),
      context.getClass(),
    ]);
  }
}
