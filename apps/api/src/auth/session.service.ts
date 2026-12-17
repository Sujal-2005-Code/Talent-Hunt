import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccountStatus, type UserRole } from '@prisma/client';
import type { EnvConfig } from '../config/env';
import { computeOnboardingCompletion } from '../onboarding/onboarding-status.utils';
import { PrismaService } from '../prisma/prisma.service';
import type { PermissionKey, PlatformRole } from '../rbac/rbac.catalog';
import { RbacService } from '../rbac/rbac.service';
import type { SessionCookieConfig } from './cookie.utils';
import { generateSecureToken, hashTokenSha256 } from './token-crypto.utils';

export interface SessionAuthenticatedUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  roles: PlatformRole[];
  permissions: PermissionKey[];
  onboardingComplete?: boolean;
  status: AccountStatus;
  createdAt: Date;
}

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<EnvConfig, true>,
    private readonly rbacService: RbacService,
  ) {}

  getCookieConfig(): SessionCookieConfig {
    const nodeEnv = this.configService.get('NODE_ENV', { infer: true });
    return {
      cookieName: this.configService.get('COOKIE_NAME', { infer: true }),
      cookieDomain: this.configService.get('COOKIE_DOMAIN', { infer: true }),
      sameSite: this.configService.get('COOKIE_SAMESITE', { infer: true }),
      ttlSeconds: this.configService.get('SESSION_TTL_SECONDS', { infer: true }),
      isProduction: nodeEnv === 'production',
    };
  }

  generateToken(): string {
    return generateSecureToken();
  }

  hashToken(rawToken: string): string {
    return hashTokenSha256(rawToken);
  }

  async createSession(
    userId: string,
  ): Promise<{ sessionId: string; rawToken: string; expiresAt: Date }> {
    const rawToken = this.generateToken();
    const tokenHash = this.hashToken(rawToken);
    const { ttlSeconds } = this.getCookieConfig();
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

    const session = await this.prisma.session.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
      select: {
        id: true,
        expiresAt: true,
      },
    });

    return {
      sessionId: session.id,
      rawToken,
      expiresAt: session.expiresAt,
    };
  }

  async validateSession(rawToken: string): Promise<SessionAuthenticatedUser | null> {
    if (!rawToken) {
      return null;
    }

    const tokenHash = this.hashToken(rawToken);
    const now = new Date();

    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        expiresAt: true,
        lastActiveAt: true,
        revokedAt: true,
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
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
        },
      },
    });

    if (!session) {
      return null;
    }

    if (session.revokedAt !== null || session.expiresAt.getTime() <= now.getTime()) {
      return null;
    }

    if (session.user.status !== AccountStatus.ACTIVE || !session.user.emailVerified) {
      return null;
    }

    if (now.getTime() - session.lastActiveAt.getTime() >= 60_000) {
      await this.prisma.session.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { lastActiveAt: now },
      });
    }

    const authz = this.rbacService.extractAuthorizationFromUserRoles(session.user.userRoles ?? []);
    const onboarding = computeOnboardingCompletion({
      roles: authz.roles,
      commonStatus: session.user.userProfile?.commonStatus,
      talentStatus: session.user.talentProfile?.onboardingStatus,
      recruiterStatus: session.user.recruiterProfile?.onboardingStatus,
    });

    return {
      id: session.user.id,
      fullName: session.user.fullName,
      email: session.user.email,
      role: session.user.role,
      roles: authz.roles,
      permissions: authz.permissions,
      onboardingComplete: onboarding.isComplete,
      status: session.user.status,
      createdAt: session.user.createdAt,
    };
  }

  async revokeSessionByToken(rawToken: string): Promise<void> {
    if (!rawToken) {
      return;
    }

    const tokenHash = this.hashToken(rawToken);
    await this.prisma.session.updateMany({
      where: {
        tokenHash,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }
}
