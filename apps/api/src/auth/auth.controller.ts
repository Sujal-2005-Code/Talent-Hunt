import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { type ApiSuccessResponse, createSuccessResponse } from '../common/dto/api-response';
import {
  AuthService,
  type PendingRegistrationResponse,
  type SafeRegisteredUser,
} from './auth.service';
import {
  buildClearCookieOptions,
  buildSessionCookieOptions,
  extractCookieValue,
} from './cookie.utils';
import { LoginDto } from './dto/login.dto';
import { PasswordResetConfirmDto } from './dto/password-reset-confirm.dto';
import { PasswordResetRequestDto } from './dto/password-reset-request.dto';
import { RegisterDto } from './dto/register.dto';
import { VerifyEmailConfirmDto } from './dto/verify-email-confirm.dto';
import { VerifyEmailRequestDto } from './dto/verify-email-request.dto';
import { OriginCsrfGuard } from './origin-csrf.guard';
import { SessionService } from './session.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sessionService: SessionService,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(
    @Body() dto: RegisterDto,
    @Req() request?: Request,
  ): Promise<ApiSuccessResponse<PendingRegistrationResponse>> {
    const registration = await this.authService.register(dto, request?.ip);
    return createSuccessResponse(registration);
  }

  @Post('verify-email/request')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async requestEmailVerification(
    @Body() dto: VerifyEmailRequestDto,
    @Req() request: Request,
  ): Promise<ApiSuccessResponse<{ sent: true; message: string }>> {
    const result = await this.authService.requestEmailVerification(dto.email, request.ip);
    return createSuccessResponse(result);
  }

  @Post('verify-email/confirm')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async confirmEmailVerification(
    @Body() dto: VerifyEmailConfirmDto,
  ): Promise<ApiSuccessResponse<{ verified: true; message: string }>> {
    const result = await this.authService.confirmEmailVerification(dto.token);
    return createSuccessResponse(result);
  }

  @Post('password-reset/request')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async requestPasswordReset(
    @Body() dto: PasswordResetRequestDto,
    @Req() request: Request,
  ): Promise<ApiSuccessResponse<{ sent: true; message: string }>> {
    const result = await this.authService.requestPasswordReset(dto.email, request.ip);
    return createSuccessResponse(result);
  }

  @Post('password-reset/confirm')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async confirmPasswordReset(
    @Body() dto: PasswordResetConfirmDto,
  ): Promise<ApiSuccessResponse<{ reset: true; message: string }>> {
    const result = await this.authService.confirmPasswordReset(dto.token, dto.newPassword);
    return createSuccessResponse(result);
  }

  @Post('login')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ApiSuccessResponse<SafeRegisteredUser>> {
    const { user, rawToken, expiresAt } = await this.authService.login(dto);
    const cookieConfig = this.sessionService.getCookieConfig();

    response.cookie(
      cookieConfig.cookieName,
      rawToken,
      buildSessionCookieOptions(cookieConfig, expiresAt),
    );

    return createSuccessResponse(user);
  }

  @Get('me')
  async me(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ApiSuccessResponse<SafeRegisteredUser>> {
    const cookieConfig = this.sessionService.getCookieConfig();
    const rawToken = extractCookieValue(request.headers.cookie, cookieConfig.cookieName);

    try {
      const user = await this.authService.getAuthenticatedUser(rawToken);
      return createSuccessResponse(user);
    } catch (error) {
      if (error instanceof UnauthorizedException && rawToken) {
        response.clearCookie(cookieConfig.cookieName, buildClearCookieOptions(cookieConfig));
      }
      throw error;
    }
  }

  @Post('logout')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ApiSuccessResponse<{ loggedOut: true }>> {
    const cookieConfig = this.sessionService.getCookieConfig();
    const rawToken = extractCookieValue(request.headers.cookie, cookieConfig.cookieName);

    const result = await this.authService.logout(rawToken);
    response.clearCookie(cookieConfig.cookieName, buildClearCookieOptions(cookieConfig));

    return createSuccessResponse(result);
  }
}
