import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccountStatus, Prisma, UserRole } from '@prisma/client';
import type { EnvConfig } from '../config/env';
import { EmailService } from '../email/email.service';
import { computeOnboardingCompletion } from '../onboarding/onboarding-status.utils';
import { PrismaService } from '../prisma/prisma.service';
import { RbacService } from '../rbac/rbac.service';
import { AuthRateLimitService } from './auth-rate-limit.service';
import { AuthTokenService } from './auth-token.service';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
import { PasswordService } from './password.service';
import { type SessionAuthenticatedUser, SessionService } from './session.service';
import { generateSecureToken, hashTokenSha256 } from './token-crypto.utils';

export type SafeRegisteredUser = SessionAuthenticatedUser;

export interface PendingRegistrationResponse {
  fullName: string;
  email: string;
  status: 'PENDING_VERIFICATION';
  pendingVerification: true;
  expiresAt: Date;
  message: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
    private readonly sessionService: SessionService,
    private readonly authTokenService: AuthTokenService,
    private readonly emailService: EmailService,
    private readonly authRateLimitService: AuthRateLimitService,
    private readonly configService: ConfigService<EnvConfig, true>,
    private readonly rbacService: RbacService,
  ) {}

  async register(dto: RegisterDto, clientIp?: string): Promise<PendingRegistrationResponse> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const normalizedFullName = dto.fullName.trim().replace(/\s+/g, ' ');

    this.authRateLimitService.enforceEmailActionLimit('register', normalizedEmail, clientIp);

    const existing = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException('An account with this email address already exists.');
    }

    const passwordHash = await this.passwordService.hashPassword(dto.password);
    const rawToken = generateSecureToken();
    const tokenHash = hashTokenSha256(rawToken);
    const ttlSeconds = this.configService.get('EMAIL_VERIFICATION_TTL_SECONDS', { infer: true });
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
    const expiresInHours = Math.max(1, Math.round(ttlSeconds / 3600));

    let pendingRecord: { id: string; fullName: string; email: string; expiresAt: Date };
    try {
      pendingRecord = await this.prisma.$transaction(async (tx) => {
        const existingPermanent = await tx.user.findUnique({
          where: { email: normalizedEmail },
          select: { id: true },
        });
        if (existingPermanent) {
          throw new ConflictException('An account with this email address already exists.');
        }

        await tx.pendingRegistration.deleteMany({
          where: { expiresAt: { lte: now } },
        });

        return tx.pendingRegistration.upsert({
          where: { email: normalizedEmail },
          create: {
            email: normalizedEmail,
            fullName: normalizedFullName,
            passwordHash,
            role: UserRole.TALENT,
            verificationTokenHash: tokenHash,
            expiresAt,
          },
          update: {
            fullName: normalizedFullName,
            passwordHash,
            role: UserRole.TALENT,
            verificationTokenHash: tokenHash,
            expiresAt,
          },
          select: {
            id: true,
            fullName: true,
            email: true,
            expiresAt: true,
          },
        });
      });
    } catch (error) {
      if (error instanceof ConflictException) {
        throw error;
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An account with this email address already exists.');
      }

      const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : 'UNKNOWN';
      this.logger.error(`Pending registration failed due to database error (code=${code}).`);
      throw new InternalServerErrorException('Unable to complete registration right now.');
    }

    const verificationUrl = this.buildFrontendAuthUrl('/verify-email', rawToken);
    try {
      await this.emailService.sendEmailVerification({
        to: pendingRecord.email,
        fullName: pendingRecord.fullName,
        verificationUrl,
        expiresInHours,
      });
    } catch (error) {
      await this.prisma.pendingRegistration.deleteMany({
        where: { id: pendingRecord.id, verificationTokenHash: tokenHash },
      });
      this.logger.warn('Verification email delivery failed; temporary registration removed.');
      throw error;
    }

    return {
      fullName: pendingRecord.fullName,
      email: pendingRecord.email,
      status: AccountStatus.PENDING_VERIFICATION,
      pendingVerification: true,
      expiresAt: pendingRecord.expiresAt,
      message: 'Verification email sent. Please check your inbox to activate your account.',
    };
  }

  async requestEmailVerification(
    email: string,
    clientIp?: string,
  ): Promise<{ sent: true; message: string }> {
    const normalizedEmail = email.trim().toLowerCase();
    this.authRateLimitService.enforceEmailActionLimit(
      'verify_email_request',
      normalizedEmail,
      clientIp,
    );

    const now = new Date();
    await this.prisma.pendingRegistration.deleteMany({
      where: { expiresAt: { lte: now } },
    });

    const pending = await this.prisma.pendingRegistration.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        fullName: true,
        email: true,
        verificationTokenHash: true,
        expiresAt: true,
      },
    });

    if (pending && pending.expiresAt > now) {
      const ttlSeconds = this.configService.get('EMAIL_VERIFICATION_TTL_SECONDS', { infer: true });
      const rawToken = generateSecureToken();
      const tokenHash = hashTokenSha256(rawToken);
      const nextExpiresAt = new Date(Date.now() + ttlSeconds * 1000);
      const expiresInHours = Math.max(1, Math.round(ttlSeconds / 3600));

      const rotated = await this.prisma.pendingRegistration.updateMany({
        where: {
          id: pending.id,
          verificationTokenHash: pending.verificationTokenHash,
          expiresAt: { gt: now },
        },
        data: {
          verificationTokenHash: tokenHash,
          expiresAt: nextExpiresAt,
        },
      });

      if (rotated.count === 1) {
        const verificationUrl = this.buildFrontendAuthUrl('/verify-email', rawToken);
        try {
          await this.emailService.sendEmailVerification({
            to: pending.email,
            fullName: pending.fullName,
            verificationUrl,
            expiresInHours,
            isResend: true,
          });
        } catch (error) {
          await this.prisma.pendingRegistration.updateMany({
            where: { id: pending.id, verificationTokenHash: tokenHash },
            data: {
              verificationTokenHash: pending.verificationTokenHash,
              expiresAt: pending.expiresAt,
            },
          });
          throw error;
        }
      }
    } else {
      const legacyUser = await this.prisma.user.findUnique({
        where: { email: normalizedEmail },
        select: {
          id: true,
          fullName: true,
          email: true,
          status: true,
          emailVerified: true,
        },
      });

      if (
        legacyUser &&
        legacyUser.status === AccountStatus.PENDING_VERIFICATION &&
        !legacyUser.emailVerified
      ) {
        const { rawToken, tokenHash, expiresInHours } =
          await this.authTokenService.issueEmailVerificationToken(legacyUser.id);
        const verificationUrl = this.buildFrontendAuthUrl('/verify-email', rawToken);

        try {
          await this.emailService.sendEmailVerification({
            to: legacyUser.email,
            fullName: legacyUser.fullName,
            verificationUrl,
            expiresInHours,
            isResend: true,
          });
        } catch (error) {
          await this.authTokenService.revokeTokenByHash(tokenHash);
          throw error;
        }
      }
    }

    return {
      sent: true,
      message:
        'If an eligible registration matches that email address, a verification email has been sent.',
    };
  }

  async confirmEmailVerification(token: string): Promise<{ verified: true; message: string }> {
    const trimmed = token.trim();
    if (!trimmed) {
      throw new BadRequestException('Verification token is invalid or has expired.');
    }

    const tokenHash = hashTokenSha256(trimmed);
    const now = new Date();

    const pendingLookup = await this.prisma.pendingRegistration.findUnique({
      where: { verificationTokenHash: tokenHash },
      select: { id: true, expiresAt: true },
    });

    if (pendingLookup) {
      if (pendingLookup.expiresAt <= now) {
        await this.prisma.pendingRegistration.deleteMany({
          where: { id: pendingLookup.id, expiresAt: { lte: now } },
        });
        throw new BadRequestException('Verification token is invalid or has expired.');
      }

      try {
        await this.prisma.$transaction(async (tx) => {
          const pending = await tx.pendingRegistration.findUnique({
            where: { verificationTokenHash: tokenHash },
            select: {
              id: true,
              email: true,
              fullName: true,
              passwordHash: true,
              expiresAt: true,
            },
          });

          if (!pending || pending.expiresAt <= now) {
            throw new BadRequestException('Verification token is invalid or has expired.');
          }

          const consumed = await tx.pendingRegistration.deleteMany({
            where: {
              id: pending.id,
              verificationTokenHash: tokenHash,
              expiresAt: { gt: now },
            },
          });

          if (consumed.count !== 1) {
            throw new BadRequestException('Verification token is invalid or has expired.');
          }

          const existingPermanent = await tx.user.findUnique({
            where: { email: pending.email },
            select: { id: true },
          });

          if (existingPermanent) {
            throw new ConflictException('An account with this email address already exists.');
          }

          const createdUser = await tx.user.create({
            data: {
              fullName: pending.fullName,
              email: pending.email,
              passwordHash: pending.passwordHash,
              role: UserRole.TALENT,
              status: AccountStatus.ACTIVE,
              emailVerified: true,
              emailVerifiedAt: now,
            },
            select: { id: true },
          });

          await this.rbacService.assignDefaultTalentRole(createdUser.id, tx);
        });
      } catch (error) {
        if (error instanceof BadRequestException || error instanceof ConflictException) {
          throw error;
        }
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException('An account with this email address already exists.');
        }
        throw error;
      }

      return {
        verified: true,
        message: 'Your email has been verified. Your account is now active and you can sign in.',
      };
    }

    await this.authTokenService.consumeEmailVerificationToken(trimmed);
    return {
      verified: true,
      message: 'Your email has been verified. You can now sign in.',
    };
  }

  async requestPasswordReset(
    email: string,
    clientIp?: string,
  ): Promise<{ sent: true; message: string }> {
    const normalizedEmail = email.trim().toLowerCase();
    this.authRateLimitService.enforceEmailActionLimit(
      'password_reset_request',
      normalizedEmail,
      clientIp,
    );

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        fullName: true,
        email: true,
        status: true,
        emailVerified: true,
      },
    });

    if (user && user.status === AccountStatus.ACTIVE && user.emailVerified) {
      const { rawToken, tokenHash, expiresInMinutes } =
        await this.authTokenService.issuePasswordResetToken(user.id);
      const resetUrl = this.buildFrontendAuthUrl('/reset-password', rawToken);

      try {
        await this.emailService.sendPasswordReset({
          to: user.email,
          fullName: user.fullName,
          resetUrl,
          expiresInMinutes,
        });
      } catch (error) {
        await this.authTokenService.revokeTokenByHash(tokenHash);
        throw error;
      }
    }

    return {
      sent: true,
      message:
        'If an active account matches that email address, password reset instructions have been sent.',
    };
  }

  async confirmPasswordReset(
    token: string,
    newPassword: string,
  ): Promise<{ reset: true; message: string }> {
    const newPasswordHash = await this.passwordService.hashPassword(newPassword);
    await this.authTokenService.consumePasswordResetToken(token, newPasswordHash);
    return {
      reset: true,
      message: 'Your password has been updated. Please sign in with your new password.',
    };
  }

  async login(
    dto: LoginDto,
  ): Promise<{ user: SafeRegisteredUser; rawToken: string; expiresAt: Date }> {
    const normalizedEmail = dto.email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        fullName: true,
        email: true,
        passwordHash: true,
        role: true,
        status: true,
        emailVerified: true,
        createdAt: true,
        userProfile: {
          select: {
            commonStatus: true,
          },
        },
        talentProfile: {
          select: {
            onboardingStatus: true,
          },
        },
        recruiterProfile: {
          select: {
            onboardingStatus: true,
          },
        },
        userRoles: {
          select: {
            role: {
              select: {
                name: true,
                rolePermissions: {
                  select: {
                    permission: {
                      select: {
                        key: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const passwordValid = await this.passwordService.verifyPassword(
      user.passwordHash,
      dto.password,
    );

    if (!passwordValid) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (user.status === AccountStatus.PENDING_VERIFICATION || !user.emailVerified) {
      throw new ForbiddenException(
        'Account email verification is pending. Please verify your email before signing in.',
      );
    }

    if (user.status === AccountStatus.SUSPENDED) {
      throw new ForbiddenException('This account is currently suspended.');
    }

    const session = await this.sessionService.createSession(user.id);
    const authz = this.rbacService.extractAuthorizationFromUserRoles(user.userRoles ?? []);
    const onboarding = computeOnboardingCompletion({
      roles: authz.roles,
      commonStatus: user.userProfile?.commonStatus,
      talentStatus: user.talentProfile?.onboardingStatus,
      recruiterStatus: user.recruiterProfile?.onboardingStatus,
    });

    return {
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        roles: authz.roles,
        permissions: authz.permissions,
        onboardingComplete: onboarding.isComplete,
        status: user.status,
        createdAt: user.createdAt,
      },
      rawToken: session.rawToken,
      expiresAt: session.expiresAt,
    };
  }

  async getAuthenticatedUser(rawToken: string | null): Promise<SafeRegisteredUser> {
    if (!rawToken) {
      throw new UnauthorizedException('Authentication required.');
    }

    const user = await this.sessionService.validateSession(rawToken);
    if (!user) {
      throw new UnauthorizedException('Session is invalid or expired.');
    }

    return user;
  }

  async logout(rawToken: string | null): Promise<{ loggedOut: true }> {
    if (rawToken) {
      await this.sessionService.revokeSessionByToken(rawToken);
    }
    return { loggedOut: true };
  }

  private buildFrontendAuthUrl(
    routePath: '/verify-email' | '/reset-password',
    token: string,
  ): string {
    const origin = this.configService.get('FRONTEND_ORIGIN', { infer: true }).replace(/\/+$/, '');
    return `${origin}${routePath}?token=${encodeURIComponent(token)}`;
  }
}
