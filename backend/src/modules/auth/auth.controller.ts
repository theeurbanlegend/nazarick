import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import {
  AllowNoBusiness,
  AllowSuspended,
  CurrentMerchant,
  Public,
} from '../../common/decorators/auth.decorators';
import { AuthMe, AuthResponse } from '../../common/presenters/api-types';
import { MerchantPrincipal } from '../../common/types/auth';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto } from './dto/register.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('register')
  registerMerchant(@Body() dto: RegisterDto): Promise<AuthResponse> {
    return this.auth.register(dto);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto): Promise<AuthResponse> {
    return this.auth.login(dto);
  }

  @AllowSuspended()
  @AllowNoBusiness()
  @Get('me')
  getMe(@CurrentMerchant() merchant: MerchantPrincipal): Promise<AuthMe> {
    return this.auth.me(merchant.userId);
  }
}
