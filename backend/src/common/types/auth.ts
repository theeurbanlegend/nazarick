import { Request } from 'express';
import { TOKEN_TYPES } from '../constants';
import { UserRole } from './enums';

export interface MerchantPrincipal {
  kind: typeof TOKEN_TYPES.MERCHANT;
  userId: string;
  role: UserRole;
  businessId: string | null;
}

export interface CustomerPrincipal {
  kind: typeof TOKEN_TYPES.CUSTOMER;
  customerId: string;
}

export type Principal = MerchantPrincipal | CustomerPrincipal;

export interface MerchantTokenClaims {
  sub: string;
  typ: typeof TOKEN_TYPES.MERCHANT;
  role: UserRole;
  businessId: string | null;
}

export interface CustomerTokenClaims {
  sub: string;
  typ: typeof TOKEN_TYPES.CUSTOMER;
}

export interface AuthenticatedRequest extends Request {
  principal?: Principal;
}

export interface BusinessScopedPrincipal extends MerchantPrincipal {
  businessId: string;
}
