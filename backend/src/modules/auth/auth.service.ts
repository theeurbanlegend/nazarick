import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { DataSource } from 'typeorm';
import { BCRYPT_ROUNDS, ERROR_CODES } from '../../common/constants';
import {
  AppException,
  unauthenticated,
} from '../../common/errors/app.exception';
import { AuthMe, AuthResponse } from '../../common/presenters/api-types';
import {
  presentBusiness,
  presentUser,
} from '../../common/presenters/presenters';
import { UserRole } from '../../common/types/enums';
import { isUniqueViolation } from '../../common/util/unique-violation';
import { Business, User } from '../../database/entities';
import {
  BusinessRepository,
  UserRepository,
} from '../../database/repositories';
import { LoginDto, RegisterDto } from './dto/register.dto';
import { TokenService } from './token.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly users: UserRepository,
    private readonly businesses: BusinessRepository,
    private readonly tokens: TokenService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponse> {
    if (await this.users.existsBy({ email: dto.email }))
      throw this.emailTaken();
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    try {
      const { user, business } = await this.dataSource.transaction(
        async (tx) => {
          const user = await tx.save(
            tx.create(User, {
              email: dto.email,
              passwordHash,
              role: UserRole.MERCHANT_OWNER,
            }),
          );
          const business = await tx.save(
            tx.create(Business, {
              ownerUserId: user.id,
              name: dto.business.name,
              category: dto.business.category,
              location: dto.business.location,
              logoUrl: dto.business.logoUrl ?? null,
              contactPhone: dto.business.contactPhone ?? null,
              contactEmail: dto.business.contactEmail ?? null,
            }),
          );
          return { user, business };
        },
      );
      return this.session(user, business);
    } catch (error) {
      if (isUniqueViolation(error, 'email')) throw this.emailTaken();
      throw error;
    }
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const user = await this.users.findOneBy({ email: dto.email });
    const valid =
      user && (await bcrypt.compare(dto.password, user.passwordHash));
    if (!user || !valid)
      throw unauthenticated('Email or password is incorrect');
    const business = await this.businesses.findOneBy({ ownerUserId: user.id });
    return this.session(user, business);
  }

  async me(userId: string): Promise<AuthMe> {
    const user = await this.users.findOneBy({ id: userId });
    if (!user) throw unauthenticated();
    const business = await this.businesses.findOneBy({ ownerUserId: user.id });
    return {
      user: presentUser(user, business?.id ?? null),
      business: business ? presentBusiness(business) : null,
    };
  }

  private async session(
    user: User,
    business: Business | null,
  ): Promise<AuthResponse> {
    const token = await this.tokens.signMerchant({
      id: user.id,
      role: user.role,
      businessId: business?.id ?? null,
    });
    return {
      token,
      user: presentUser(user, business?.id ?? null),
      business: business ? presentBusiness(business) : null,
    };
  }

  private emailTaken(): AppException {
    return new AppException(
      ERROR_CODES.EMAIL_TAKEN,
      'An account with this email already exists',
      { field: 'email' },
    );
  }
}
