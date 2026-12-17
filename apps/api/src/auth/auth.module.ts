import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module';
import { AuthRateLimitService } from './auth-rate-limit.service';
import { AuthTokenService } from './auth-token.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OriginCsrfGuard } from './origin-csrf.guard';
import { PasswordService } from './password.service';
import { SessionAuthGuard } from './session-auth.guard';
import { SessionService } from './session.service';

@Module({
  imports: [EmailModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordService,
    SessionService,
    SessionAuthGuard,
    AuthTokenService,
    AuthRateLimitService,
    OriginCsrfGuard,
  ],
  exports: [
    AuthService,
    PasswordService,
    SessionService,
    SessionAuthGuard,
    AuthTokenService,
    AuthRateLimitService,
    OriginCsrfGuard,
  ],
})
export class AuthModule {}
