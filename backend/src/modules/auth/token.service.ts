import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { TOKEN_TYPES } from '../../common/constants';
import {
  CustomerTokenClaims,
  MerchantTokenClaims,
} from '../../common/types/auth';
import { UserRole } from '../../common/types/enums';
import { AppConfig } from '../../config/app-config.service';

type Expiry = number | `${number}${'s' | 'm' | 'h' | 'd' | 'w' | 'y'}`;

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: AppConfig,
  ) {}

  signMerchant(user: {
    id: string;
    role: UserRole;
    businessId: string | null;
  }): Promise<string> {
    const claims: MerchantTokenClaims = {
      sub: user.id,
      typ: TOKEN_TYPES.MERCHANT,
      role: user.role,
      businessId: user.businessId,
    };
    return this.jwt.signAsync(claims, {
      secret: this.config.get('JWT_SECRET'),
      expiresIn: this.config.get('JWT_EXPIRES_IN') as Expiry,
    });
  }

  signCustomer(customerId: string): Promise<string> {
    const claims: CustomerTokenClaims = {
      sub: customerId,
      typ: TOKEN_TYPES.CUSTOMER,
    };
    return this.jwt.signAsync(claims, {
      secret: this.config.get('JWT_SECRET'),
      expiresIn: this.config.get('CUSTOMER_TOKEN_EXPIRES_IN') as Expiry,
    });
  }

  async verifyMerchant(token: string): Promise<MerchantTokenClaims | null> {
    const claims = await this.verify<MerchantTokenClaims>(token);
    return claims?.typ === TOKEN_TYPES.MERCHANT ? claims : null;
  }

  async verifyCustomer(token: string): Promise<CustomerTokenClaims | null> {
    const claims = await this.verify<CustomerTokenClaims>(token);
    return claims?.typ === TOKEN_TYPES.CUSTOMER ? claims : null;
  }

  private async verify<T extends object>(token: string): Promise<T | null> {
    try {
      return await this.jwt.verifyAsync<T>(token, {
        secret: this.config.get('JWT_SECRET'),
      });
    } catch {
      return null;
    }
  }
}
