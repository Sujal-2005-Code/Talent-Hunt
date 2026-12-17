import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountStatus,
  AchievementVerificationStatus,
  BadgeCategory,
  BadgeStatus,
  OnboardingProgressState,
  Prisma,
  ProfileVisibility,
  type Badge,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import type { AwardBadgeDto } from './dto/award-badge.dto';
import type { RevokeBadgeDto } from './dto/revoke-badge.dto';

export interface BadgeCatalogItemResponse {
  id: string;
  slug: string;
  name: string;
  description: string;
  iconKey: string;
  imageUrl: string | null;
  category: BadgeCategory;
  criteriaKey: string;
  criteriaSummary: string;
  allowMultiple: boolean;
}

export interface EarnedBadgeResponse {
  id: string;
  status: BadgeStatus;
  awardReason: string | null;
  awardedAt: string;
  badge: BadgeCatalogItemResponse;
  relatedAchievement: {
    id: string;
    title: string;
    verificationStatus: AchievementVerificationStatus;
  } | null;
}

const EARNED_BADGE_INCLUDE = {
  badge: {
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      iconKey: true,
      imageUrl: true,
      category: true,
      criteriaKey: true,
      criteriaSummary: true,
      allowMultiple: true,
    },
  },
  relatedAchievement: {
    select: {
      id: true,
      title: true,
      verificationStatus: true,
    },
  },
} satisfies Prisma.UserBadgeInclude;

type EarnedBadgeWithRelations = Prisma.UserBadgeGetPayload<{
  include: typeof EARNED_BADGE_INCLUDE;
}>;

@Injectable()
export class BadgesService {
  constructor(private readonly prisma: PrismaService) {}

  async listAvailableBadges(): Promise<{ badges: BadgeCatalogItemResponse[] }> {
    const badges = await this.prisma.badge.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    return {
      badges: badges.map((badge) => this.toCatalogItem(badge)),
    };
  }

  async getMyEarnedBadges(
    authUser: SessionAuthenticatedUser,
  ): Promise<{ badges: EarnedBadgeResponse[] }> {
    const awards = await this.prisma.userBadge.findMany({
      where: {
        userId: authUser.id,
        status: BadgeStatus.ACTIVE,
      },
      orderBy: [{ awardedAt: 'desc' }],
      include: EARNED_BADGE_INCLUDE,
    });

    return {
      badges: awards.map((award) => this.toEarnedResponse(award)),
    };
  }

  async awardBadge(
    actorUser: SessionAuthenticatedUser,
    dto: AwardBadgeDto,
  ): Promise<{ award: EarnedBadgeResponse }> {
    if (dto.userId === actorUser.id) {
      throw new ForbiddenException('You cannot award official platform badges to yourself.');
    }

    const [recipient, badge] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: dto.userId },
        select: { id: true, status: true },
      }),
      this.prisma.badge.findUnique({
        where: { slug: dto.badgeSlug },
      }),
    ]);

    if (!recipient) {
      throw new NotFoundException('Recipient user account was not found.');
    }

    if (recipient.status !== AccountStatus.ACTIVE) {
      throw new BadRequestException('Official badges can only be awarded to active accounts.');
    }

    if (!badge || !badge.isActive) {
      throw new NotFoundException('Requested platform badge is not available.');
    }

    if (dto.relatedAchievementId) {
      const achievement = await this.prisma.achievement.findUnique({
        where: { id: dto.relatedAchievementId },
        select: {
          id: true,
          userId: true,
          verificationStatus: true,
        },
      });

      if (!achievement || achievement.userId !== recipient.id) {
        throw new BadRequestException(
          'Related achievement was not found for the specified recipient.',
        );
      }

      if (achievement.verificationStatus !== AchievementVerificationStatus.VERIFIED) {
        throw new BadRequestException(
          'Official platform badges cannot be awarded based on unverified claims.',
        );
      }
    } else if (badge.slug === 'verified-achievement') {
      const verifiedCount = await this.prisma.achievement.count({
        where: {
          userId: recipient.id,
          verificationStatus: AchievementVerificationStatus.VERIFIED,
        },
      });
      if (verifiedCount < 1) {
        throw new BadRequestException(
          'The Verified Achievement badge requires at least one verified achievement.',
        );
      }
    }

    const dedupKey =
      badge.allowMultiple && dto.relatedAchievementId ? dto.relatedAchievementId : 'SINGLETON';

    const existing = await this.prisma.userBadge.findUnique({
      where: {
        userId_badgeId_dedupKey: {
          userId: recipient.id,
          badgeId: badge.id,
          dedupKey,
        },
      },
      include: EARNED_BADGE_INCLUDE,
    });

    if (existing) {
      if (existing.status === BadgeStatus.ACTIVE) {
        throw new ConflictException(
          'This recipient has already been awarded this badge under its criteria.',
        );
      }

      const reactivated = await this.prisma.userBadge.update({
        where: { id: existing.id },
        data: {
          status: BadgeStatus.ACTIVE,
          relatedAchievementId: dto.relatedAchievementId ?? existing.relatedAchievementId,
          awardedByUserId: actorUser.id,
          awardReason: dto.awardReason ?? badge.criteriaSummary,
          awardedAt: new Date(),
        },
        include: EARNED_BADGE_INCLUDE,
      });

      return { award: this.toEarnedResponse(reactivated) };
    }

    try {
      const created = await this.prisma.userBadge.create({
        data: {
          userId: recipient.id,
          badgeId: badge.id,
          relatedAchievementId: dto.relatedAchievementId ?? null,
          awardedByUserId: actorUser.id,
          status: BadgeStatus.ACTIVE,
          dedupKey,
          awardReason: dto.awardReason ?? badge.criteriaSummary,
        },
        include: EARNED_BADGE_INCLUDE,
      });

      return { award: this.toEarnedResponse(created) };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(
          'This recipient has already been awarded this badge under its criteria.',
        );
      }
      throw error;
    }
  }

  async revokeBadgeAward(
    _actorUser: SessionAuthenticatedUser,
    awardId: string,
    dto: RevokeBadgeDto,
  ): Promise<{ award: EarnedBadgeResponse }> {
    const existing = await this.prisma.userBadge.findUnique({
      where: { id: awardId },
      include: EARNED_BADGE_INCLUDE,
    });

    if (!existing) {
      throw new NotFoundException('Badge award record not found.');
    }

    if (existing.status === BadgeStatus.REVOKED) {
      throw new ConflictException('This badge award has already been revoked.');
    }

    const updated = await this.prisma.userBadge.update({
      where: { id: existing.id },
      data: {
        status: BadgeStatus.REVOKED,
        awardReason: dto.reason ? `Revoked: ${dto.reason}` : existing.awardReason,
      },
      include: EARNED_BADGE_INCLUDE,
    });

    return { award: this.toEarnedResponse(updated) };
  }

  async awardVerifiedAchievementBadgeIfEligible(
    userId: string,
    verifiedAchievementId: string,
    reviewerUserId: string,
  ): Promise<void> {
    const badge = await this.prisma.badge?.findUnique({
      where: { slug: 'verified-achievement' },
    });
    if (!badge || !badge.isActive) {
      return;
    }

    const dedupKey = badge.allowMultiple ? verifiedAchievementId : 'SINGLETON';
    const existing = await this.prisma.userBadge?.findUnique({
      where: {
        userId_badgeId_dedupKey: {
          userId,
          badgeId: badge.id,
          dedupKey,
        },
      },
    });
    if (existing?.status === BadgeStatus.ACTIVE) {
      return;
    }

    try {
      await this.prisma.userBadge?.upsert({
        where: {
          userId_badgeId_dedupKey: {
            userId,
            badgeId: badge.id,
            dedupKey,
          },
        },
        update: {
          status: BadgeStatus.ACTIVE,
          relatedAchievementId: verifiedAchievementId,
          awardedByUserId: reviewerUserId,
          awardReason: badge.criteriaSummary,
          awardedAt: new Date(),
        },
        create: {
          userId,
          badgeId: badge.id,
          relatedAchievementId: verifiedAchievementId,
          awardedByUserId: reviewerUserId,
          status: BadgeStatus.ACTIVE,
          dedupKey,
          awardReason: badge.criteriaSummary,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return;
      }
      throw error;
    }
  }

  /**
   * Extensible rule hook for verified milestone evaluation (never triggered on unverified claims).
   */
  async evaluatePortfolioMilestoneIfEligible(userId: string): Promise<void> {
    const user = await this.prisma.user?.findUnique({
      where: { id: userId },
      select: {
        status: true,
        emailVerified: true,
        userProfile: { select: { visibility: true, commonStatus: true } },
        talentProfile: { select: { onboardingStatus: true } },
      },
    });
    if (
      !user ||
      user.status !== AccountStatus.ACTIVE ||
      !user.emailVerified ||
      user.userProfile?.visibility !== ProfileVisibility.PUBLIC ||
      user.userProfile.commonStatus !== OnboardingProgressState.COMPLETED ||
      user.talentProfile?.onboardingStatus !== OnboardingProgressState.COMPLETED
    ) {
      return;
    }

    const publicPortfolioCount =
      (await this.prisma.portfolioItem?.count({
        where: { userId, visibility: ProfileVisibility.PUBLIC },
      })) ?? 0;

    if (publicPortfolioCount < 1) {
      return;
    }

    const badge = await this.prisma.badge?.findUnique({
      where: { slug: 'first-portfolio-published' },
    });
    if (!badge || !badge.isActive) {
      return;
    }

    const existing = await this.prisma.userBadge?.findUnique({
      where: {
        userId_badgeId_dedupKey: {
          userId,
          badgeId: badge.id,
          dedupKey: 'SINGLETON',
        },
      },
    });
    if (existing) {
      return;
    }

    await this.prisma.userBadge?.create({
      data: {
        userId,
        badgeId: badge.id,
        status: BadgeStatus.ACTIVE,
        dedupKey: 'SINGLETON',
        awardReason: badge.criteriaSummary,
      },
    });
  }

  private toCatalogItem(
    badge: Pick<
      Badge,
      | 'id'
      | 'slug'
      | 'name'
      | 'description'
      | 'iconKey'
      | 'imageUrl'
      | 'category'
      | 'criteriaKey'
      | 'criteriaSummary'
      | 'allowMultiple'
    >,
  ): BadgeCatalogItemResponse {
    return {
      id: badge.id,
      slug: badge.slug,
      name: badge.name,
      description: badge.description,
      iconKey: badge.iconKey,
      imageUrl: badge.imageUrl ?? null,
      category: badge.category,
      criteriaKey: badge.criteriaKey,
      criteriaSummary: badge.criteriaSummary,
      allowMultiple: badge.allowMultiple,
    };
  }

  private toEarnedResponse(award: EarnedBadgeWithRelations): EarnedBadgeResponse {
    return {
      id: award.id,
      status: award.status,
      awardReason: award.awardReason ?? null,
      awardedAt: award.awardedAt.toISOString(),
      badge: this.toCatalogItem(award.badge),
      relatedAchievement: award.relatedAchievement
        ? {
            id: award.relatedAchievement.id,
            title: award.relatedAchievement.title,
            verificationStatus: award.relatedAchievement.verificationStatus,
          }
        : null,
    };
  }
}
