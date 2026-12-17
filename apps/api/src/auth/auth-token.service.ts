import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccountStatus, AuthTokenType } from '@prisma/client';
import type { EnvConfig } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { generateSecureToken, hashTokenSha256 } from './token-crypto.utils';

@Injectable()
export class AuthTokenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<EnvConfig, true>,
  ) {}

  async issueEmailVerificationToken(userId: string): Promise<{
    rawToken: string;
    tokenHash: string;
    expiresAt: Date;
    expiresInHours: number;
  }> {
    const ttlSeconds = this.configService.get('EMAIL_VERIFICATION_TTL_SECONDS', { infer: true });
    const result = await this.issueToken(userId, AuthTokenType.EMAIL_VERIFICATION, ttlSeconds);
    return {
      ...result,
      expiresInHours: Math.max(1, Math.round(ttlSeconds / 3600)),
    };
  }

  async issuePasswordResetToken(userId: string): Promise<{
    rawToken: string;
    tokenHash: string;
    expiresAt: Date;
    expiresInMinutes: number;
  }> {
    const ttlSeconds = this.configService.get('PASSWORD_RESET_TTL_SECONDS', { infer: true });
    const result = await this.issueToken(userId, AuthTokenType.PASSWORD_RESET, ttlSeconds);
    return {
      ...result,
      expiresInMinutes: Math.max(1, Math.round(ttlSeconds / 60)),
    };
  }

  async revokeTokenByHash(tokenHash: string): Promise<void> {
    await this.prisma.authToken.updateMany({
      where: {
        tokenHash,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  async consumeEmailVerificationToken(rawToken: string): Promise<{ userId: string }> {
    const trimmed = rawToken.trim();
    if (!trimmed) {
      throw new BadRequestException('Verification token is invalid or has expired.');
    }

    const tokenHash = hashTokenSha256(trimmed);
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const consumed = await tx.authToken.updateMany({
        where: {
          tokenHash,
          type: AuthTokenType.EMAIL_VERIFICATION,
          usedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          usedAt: now,
        },
      });

      if (consumed.count !== 1) {
        throw new BadRequestException('Verification token is invalid or has expired.');
      }

      const tokenRecord = await tx.authToken.findUnique({
        where: { tokenHash },
        select: {
          userId: true,
          user: {
            select: {
              status: true,
            },
          },
        },
      });

      if (!tokenRecord || tokenRecord.user.status === AccountStatus.SUSPENDED) {
        throw new ForbiddenException('This account is currently suspended.');
      }

      await tx.user.update({
        where: { id: tokenRecord.userId },
        data: {
          emailVerified: true,
          emailVerifiedAt: now,
          status: AccountStatus.ACTIVE,
        },
      });

      await tx.authToken.updateMany({
        where: {
          userId: tokenRecord.userId,
          type: AuthTokenType.EMAIL_VERIFICATION,
          usedAt: null,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      return { userId: tokenRecord.userId };
    });
  }

  async consumePasswordResetToken(
    rawToken: string,
    newPasswordHash: string,
  ): Promise<{ userId: string }> {
    const trimmed = rawToken.trim();
    if (!trimmed) {
      throw new BadRequestException('Password reset token is invalid or has expired.');
    }

    const tokenHash = hashTokenSha256(trimmed);
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const consumed = await tx.authToken.updateMany({
        where: {
          tokenHash,
          type: AuthTokenType.PASSWORD_RESET,
          usedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          usedAt: now,
        },
      });

      if (consumed.count !== 1) {
        throw new BadRequestException('Password reset token is invalid or has expired.');
      }

      const tokenRecord = await tx.authToken.findUnique({
        where: { tokenHash },
        select: {
          userId: true,
          user: {
            select: {
              status: true,
              emailVerified: true,
            },
          },
        },
      });

      if (
        !tokenRecord ||
        tokenRecord.user.status !== AccountStatus.ACTIVE ||
        !tokenRecord.user.emailVerified
      ) {
        throw new ForbiddenException(
          'Account email verification must be completed before resetting the password.',
        );
      }

      await tx.user.update({
        where: { id: tokenRecord.userId },
        data: {
          passwordHash: newPasswordHash,
        },
      });

      await tx.authToken.updateMany({
        where: {
          userId: tokenRecord.userId,
          type: AuthTokenType.PASSWORD_RESET,
          usedAt: null,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      await tx.session.updateMany({
        where: {
          userId: tokenRecord.userId,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      return { userId: tokenRecord.userId };
    });
  }

  private async issueToken(
    userId: string,
    type: AuthTokenType,
    ttlSeconds: number,
  ): Promise<{ rawToken: string; tokenHash: string; expiresAt: Date }> {
    const rawToken = generateSecureToken();
    const tokenHash = hashTokenSha256(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

    await this.prisma.$transaction(async (tx) => {
      await tx.authToken.updateMany({
        where: {
          userId,
          type,
          usedAt: null,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      await tx.authToken.create({
        data: {
          userId,
          type,
          tokenHash,
          expiresAt,
        },
      });
    });

    return {
      rawToken,
      tokenHash,
      expiresAt,
    };
  }
}
