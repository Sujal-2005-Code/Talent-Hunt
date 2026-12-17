import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AchievementVerificationStatus,
  BadgeStatus,
  MediaProcessingStatus,
  MediaResourceType,
  OnboardingProgressState,
  Prisma,
  ProfileVisibility,
  UserRole,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { OnboardingService } from '../onboarding/onboarding.service';
import { RESERVED_USERNAMES } from '../onboarding/onboarding-status.utils';
import { PrismaService } from '../prisma/prisma.service';
import type { OwnedAchievementResponse } from '../recognition/achievements.service';
import type { BadgeCatalogItemResponse, EarnedBadgeResponse } from '../recognition/badges.service';
import type { UpdateMyProfileDto } from './dto/update-my-profile.dto';
import {
  buildPublicCreatorProfilePayload,
  evaluatePublicProfileEligibility,
} from './profile-mapper.utils';
import type { PublicCreatorProfile } from './public-profile.types';

export interface MyProfileResponse {
  profile: {
    displayName: string | null;
    username: string | null;
    avatarUrl: string | null;
    avatarAssetId: string | null;
    coverUrl: string | null;
    coverAssetId: string | null;
    bio: string | null;
    country: string | null;
    stateRegion: string | null;
    city: string | null;
    websiteUrl: string | null;
    visibility: ProfileVisibility;
    commonStatus: OnboardingProgressState;
  };
  talent: {
    primaryCategoryId: string | null;
    additionalCategoryIds: string[];
    skillIds: string[];
    experienceLevel: string | null;
    yearsExperience: number | null;
    introduction: string | null;
    showcaseInterests: string[];
    onboardingStatus: OnboardingProgressState;
  };
  eligibility: {
    isEligibleForPublic: boolean;
    missingRequirements: string[];
    publicProfilePath: string | null;
  };
  preview: PublicCreatorProfile | null;
  catalog: {
    categories: Array<{
      id: string;
      slug: string;
      name: string;
      description: string | null;
      sortOrder: number;
    }>;
    skills: Array<{
      id: string;
      slug: string;
      name: string;
      categoryId: string | null;
    }>;
    showcaseInterests: string[];
  };
  achievements: OwnedAchievementResponse[];
  earnedBadges: EarnedBadgeResponse[];
  availableBadges: BadgeCatalogItemResponse[];
}

@Injectable()
export class MyProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly onboardingService: OnboardingService,
  ) {}

  async getMyProfile(authUser: SessionAuthenticatedUser): Promise<MyProfileResponse> {
    const [userRecord, catalog, achievementRows, earnedBadgeRows, badgeCatalogRows] =
      await Promise.all([
        this.prisma.user.findUnique({
          where: { id: authUser.id },
          select: {
            status: true,
            emailVerified: true,
            userRoles: {
              select: {
                role: {
                  select: {
                    name: true,
                  },
                },
              },
            },
            userProfile: {
              select: {
                displayName: true,
                username: true,
                avatarUrl: true,
                avatarAssetId: true,
                coverUrl: true,
                coverAssetId: true,
                bio: true,
                country: true,
                stateRegion: true,
                city: true,
                websiteUrl: true,
                visibility: true,
                commonStatus: true,
              },
            },
            talentProfile: {
              select: {
                primaryCategoryId: true,
                experienceLevel: true,
                yearsExperience: true,
                introduction: true,
                showcaseInterests: true,
                onboardingStatus: true,
                primaryCategory: {
                  select: {
                    slug: true,
                    name: true,
                    isActive: true,
                  },
                },
                additionalCategories: {
                  select: {
                    categoryId: true,
                    category: {
                      select: {
                        slug: true,
                        name: true,
                        isActive: true,
                      },
                    },
                  },
                },
                skills: {
                  select: {
                    skillId: true,
                    skill: {
                      select: {
                        slug: true,
                        name: true,
                        isActive: true,
                      },
                    },
                  },
                },
              },
            },
            portfolioItems: {
              where: {
                visibility: ProfileVisibility.PUBLIC,
                mediaAsset: {
                  status: MediaProcessingStatus.READY,
                  secureUrl: { not: null },
                },
              },
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
              select: {
                id: true,
                title: true,
                description: true,
                tags: true,
                visibility: true,
                sortOrder: true,
                createdAt: true,
                category: {
                  select: {
                    slug: true,
                    name: true,
                    isActive: true,
                  },
                },
                mediaAsset: {
                  select: {
                    resourceType: true,
                    secureUrl: true,
                    thumbnailUrl: true,
                    width: true,
                    height: true,
                    durationSec: true,
                    status: true,
                  },
                },
              },
            },
          },
        }),
        this.onboardingService.getCatalog(),
        this.prisma.achievement?.findMany({
          where: { userId: authUser.id },
          orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
          include: {
            supportingMediaAsset: {
              select: {
                id: true,
                resourceType: true,
                category: true,
                secureUrl: true,
                thumbnailUrl: true,
                mimeType: true,
                format: true,
                sizeBytes: true,
                width: true,
                height: true,
                durationSec: true,
                status: true,
              },
            },
            verificationAudits: {
              orderBy: [{ createdAt: 'desc' }],
              select: {
                id: true,
                action: true,
                previousStatus: true,
                newStatus: true,
                notes: true,
                createdAt: true,
              },
            },
          },
        }) ?? [],
        this.prisma.userBadge?.findMany({
          where: { userId: authUser.id, status: BadgeStatus.ACTIVE },
          orderBy: [{ awardedAt: 'desc' }],
          include: {
            badge: true,
            relatedAchievement: {
              select: {
                id: true,
                title: true,
                visibility: true,
                verificationStatus: true,
              },
            },
          },
        }) ?? [],
        this.prisma.badge?.findMany({
          where: { isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        }) ?? [],
      ]);

    if (!userRecord) {
      throw new NotFoundException('Account not found.');
    }

    const hasTalentRole = userRecord.userRoles.some(
      (assignment) => assignment.role?.name === UserRole.TALENT,
    );
    if (!hasTalentRole) {
      throw new ForbiddenException('Only accounts with the TALENT role can manage a profile.');
    }

    const common = userRecord.userProfile;
    const talent = userRecord.talentProfile;

    const visibility = common?.visibility ?? ProfileVisibility.PRIVATE;
    const commonStatus = common?.commonStatus ?? OnboardingProgressState.NOT_STARTED;
    const talentOnboardingStatus = talent?.onboardingStatus ?? OnboardingProgressState.NOT_STARTED;

    const eligibilityResult = evaluatePublicProfileEligibility({
      accountStatus: userRecord.status,
      emailVerified: userRecord.emailVerified,
      hasTalentRole,
      commonStatus,
      talentOnboardingStatus,
      displayName: common?.displayName,
      username: common?.username,
      country: common?.country,
      primaryCategoryId: talent?.primaryCategoryId,
      experienceLevel: talent?.experienceLevel,
      introduction: talent?.introduction,
      skillCount: talent?.skills.length ?? 0,
    });

    const isPubliclyLive =
      visibility === ProfileVisibility.PUBLIC &&
      eligibilityResult.isEligibleForPublic &&
      Boolean(common?.username);

    const preview: PublicCreatorProfile | null =
      common?.displayName && common?.username && talent?.experienceLevel && talent?.introduction
        ? buildPublicCreatorProfilePayload({
            username: common.username,
            displayName: common.displayName,
            avatarUrl: common.avatarUrl ?? null,
            coverUrl: common.coverUrl ?? null,
            bio: common.bio ?? null,
            country: common.country ?? null,
            stateRegion: common.stateRegion ?? null,
            city: common.city ?? null,
            websiteUrl: common.websiteUrl ?? null,
            talent: {
              experienceLevel: talent.experienceLevel,
              yearsExperience: talent.yearsExperience ?? null,
              introduction: talent.introduction,
              showcaseInterests: talent.showcaseInterests,
              primaryCategory: talent.primaryCategory,
              additionalCategories: talent.additionalCategories,
              skills: talent.skills,
            },
            portfolioItems: userRecord.portfolioItems ?? [],
            achievements: achievementRows.map((item) => ({
              id: item.id,
              title: item.title,
              description: item.description,
              achievementType: item.achievementType,
              issuingOrganization: item.issuingOrganization,
              issueDate: item.issueDate,
              achievementUrl: item.achievementUrl,
              visibility: item.visibility,
              verificationStatus: item.verificationStatus,
              verifiedAt: item.verifiedAt,
              createdAt: item.createdAt,
              supportingMediaAsset: item.supportingMediaAsset,
            })),
            earnedBadges: earnedBadgeRows,
          })
        : null;

    const mappedAchievements: OwnedAchievementResponse[] = achievementRows.map((record) => {
      const asset = record.supportingMediaAsset;
      return {
        id: record.id,
        title: record.title,
        description: record.description ?? null,
        achievementType: record.achievementType,
        issuingOrganization: record.issuingOrganization,
        issueDate: record.issueDate.toISOString(),
        achievementUrl: record.achievementUrl ?? null,
        visibility: record.visibility,
        verificationStatus: record.verificationStatus,
        verificationSubmittedAt: record.verificationSubmittedAt
          ? record.verificationSubmittedAt.toISOString()
          : null,
        verifiedAt: record.verifiedAt ? record.verifiedAt.toISOString() : null,
        rejectionReason: record.rejectionReason ?? null,
        createdAt: record.createdAt.toISOString(),
        updatedAt: record.updatedAt.toISOString(),
        supportingMedia:
          asset && asset.status === MediaProcessingStatus.READY && asset.secureUrl
            ? {
                id: asset.id,
                resourceType: asset.resourceType === MediaResourceType.VIDEO ? 'VIDEO' : 'IMAGE',
                category: asset.category,
                mediaUrl: asset.secureUrl,
                thumbnailUrl: asset.thumbnailUrl ?? null,
                mimeType: asset.mimeType,
                format: asset.format ?? null,
                sizeBytes: asset.sizeBytes,
                width: asset.width ?? null,
                height: asset.height ?? null,
                durationSec: asset.durationSec ?? null,
              }
            : null,
        verificationHistory: (record.verificationAudits ?? []).map((audit) => ({
          id: audit.id,
          action: audit.action,
          previousStatus: audit.previousStatus,
          newStatus: audit.newStatus,
          notes: audit.notes ?? null,
          createdAt: audit.createdAt.toISOString(),
        })),
      };
    });

    const mappedEarnedBadges: EarnedBadgeResponse[] = earnedBadgeRows.map((award) => ({
      id: award.id,
      status: award.status,
      awardReason: award.awardReason ?? null,
      awardedAt: award.awardedAt.toISOString(),
      badge: {
        id: award.badge.id,
        slug: award.badge.slug,
        name: award.badge.name,
        description: award.badge.description,
        iconKey: award.badge.iconKey,
        imageUrl: award.badge.imageUrl ?? null,
        category: award.badge.category,
        criteriaKey: award.badge.criteriaKey,
        criteriaSummary: award.badge.criteriaSummary,
        allowMultiple: award.badge.allowMultiple,
      },
      relatedAchievement: award.relatedAchievement
        ? {
            id: award.relatedAchievement.id,
            title: award.relatedAchievement.title,
            verificationStatus:
              award.relatedAchievement.verificationStatus ??
              AchievementVerificationStatus.UNVERIFIED,
          }
        : null,
    }));

    const mappedAvailableBadges: BadgeCatalogItemResponse[] = badgeCatalogRows.map((badge) => ({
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
    }));

    return {
      profile: {
        displayName: common?.displayName ?? null,
        username: common?.username ?? null,
        avatarUrl: common?.avatarUrl ?? null,
        avatarAssetId: common?.avatarAssetId ?? null,
        coverUrl: common?.coverUrl ?? null,
        coverAssetId: common?.coverAssetId ?? null,
        bio: common?.bio ?? null,
        country: common?.country ?? null,
        stateRegion: common?.stateRegion ?? null,
        city: common?.city ?? null,
        websiteUrl: common?.websiteUrl ?? null,
        visibility,
        commonStatus,
      },
      talent: {
        primaryCategoryId: talent?.primaryCategoryId ?? null,
        additionalCategoryIds: talent?.additionalCategories.map((item) => item.categoryId) ?? [],
        skillIds: talent?.skills.map((item) => item.skillId) ?? [],
        experienceLevel: talent?.experienceLevel ?? null,
        yearsExperience: talent?.yearsExperience ?? null,
        introduction: talent?.introduction ?? null,
        showcaseInterests: talent?.showcaseInterests ?? [],
        onboardingStatus: talentOnboardingStatus,
      },
      eligibility: {
        ...eligibilityResult,
        publicProfilePath: isPubliclyLive && common?.username ? `/u/${common.username}` : null,
      },
      preview,
      catalog: {
        categories: catalog.categories,
        skills: catalog.skills,
        showcaseInterests: catalog.showcaseInterests,
      },
      achievements: mappedAchievements,
      earnedBadges: mappedEarnedBadges,
      availableBadges: mappedAvailableBadges,
    };
  }

  async updateMyProfile(
    authUser: SessionAuthenticatedUser,
    dto: UpdateMyProfileDto,
  ): Promise<MyProfileResponse> {
    if (dto.username !== undefined && RESERVED_USERNAMES.has(dto.username)) {
      throw new BadRequestException('This username is reserved. Please choose another.');
    }

    await this.prisma.$transaction(async (tx) => {
      const userRecord = await tx.user.findUnique({
        where: { id: authUser.id },
        select: {
          status: true,
          emailVerified: true,
          userRoles: {
            select: {
              role: {
                select: {
                  name: true,
                },
              },
            },
          },
          userProfile: {
            select: {
              displayName: true,
              username: true,
              avatarUrl: true,
              avatarAssetId: true,
              coverUrl: true,
              coverAssetId: true,
              bio: true,
              country: true,
              stateRegion: true,
              city: true,
              websiteUrl: true,
              visibility: true,
              commonStatus: true,
              commonCompletedAt: true,
            },
          },
          talentProfile: {
            select: {
              id: true,
              primaryCategoryId: true,
              experienceLevel: true,
              yearsExperience: true,
              introduction: true,
              showcaseInterests: true,
              onboardingStatus: true,
              completedAt: true,
              additionalCategories: {
                select: {
                  categoryId: true,
                },
              },
              skills: {
                select: {
                  skillId: true,
                },
              },
            },
          },
        },
      });

      if (!userRecord) {
        throw new NotFoundException('Account not found.');
      }

      const hasTalentRole = userRecord.userRoles.some(
        (assignment) => assignment.role?.name === UserRole.TALENT,
      );
      if (!hasTalentRole) {
        throw new ForbiddenException('Only accounts with the TALENT role can edit a profile.');
      }

      const existingCommon = userRecord.userProfile;
      const existingTalent = userRecord.talentProfile;

      if (dto.username !== undefined && dto.username !== existingCommon?.username) {
        const conflict = await tx.userProfile.findFirst({
          where: {
            username: dto.username,
            NOT: { userId: authUser.id },
          },
          select: { id: true },
        });
        if (conflict) {
          throw new ConflictException('This username is already taken.');
        }
      }

      const nextPrimaryCategoryId =
        dto.primaryCategoryId !== undefined
          ? dto.primaryCategoryId
          : (existingTalent?.primaryCategoryId ?? null);

      if (dto.primaryCategoryId !== undefined) {
        const validPrimary = await tx.talentCategory.findFirst({
          where: { id: dto.primaryCategoryId, isActive: true },
          select: { id: true },
        });
        if (!validPrimary) {
          throw new BadRequestException('Selected primary talent category is invalid.');
        }
      }

      let resolvedAdditionalCategoryIds: string[] | undefined;
      if (dto.additionalCategoryIds !== undefined) {
        const deduped = Array.from(
          new Set(
            dto.additionalCategoryIds
              .map((id) => id.trim())
              .filter((id) => id.length > 0 && id !== nextPrimaryCategoryId),
          ),
        );
        if (deduped.length > 0) {
          const validCount = await tx.talentCategory.count({
            where: { id: { in: deduped }, isActive: true },
          });
          if (validCount !== deduped.length) {
            throw new BadRequestException('One or more additional talent categories are invalid.');
          }
        }
        resolvedAdditionalCategoryIds = deduped;
      }

      let resolvedSkillIds: string[] | undefined;
      if (dto.skillIds !== undefined) {
        const dedupedSkills = Array.from(
          new Set(dto.skillIds.map((id) => id.trim()).filter((id) => id.length > 0)),
        );
        if (dedupedSkills.length > 0) {
          const validSkillCount = await tx.skill.count({
            where: { id: { in: dedupedSkills }, isActive: true },
          });
          if (validSkillCount !== dedupedSkills.length) {
            throw new BadRequestException('One or more selected skills are invalid.');
          }
        }
        resolvedSkillIds = dedupedSkills;
      }

      const nextDisplayName =
        dto.displayName !== undefined ? dto.displayName : (existingCommon?.displayName ?? null);
      const nextUsername =
        dto.username !== undefined ? dto.username : (existingCommon?.username ?? null);
      const nextBio = dto.bio !== undefined ? dto.bio : (existingCommon?.bio ?? null);
      const nextCountry =
        dto.country !== undefined ? dto.country : (existingCommon?.country ?? null);
      const nextStateRegion =
        dto.stateRegion !== undefined ? dto.stateRegion : (existingCommon?.stateRegion ?? null);
      const nextCity = dto.city !== undefined ? dto.city : (existingCommon?.city ?? null);
      const nextWebsiteUrl =
        dto.websiteUrl !== undefined ? dto.websiteUrl : (existingCommon?.websiteUrl ?? null);

      const nextExperienceLevel =
        dto.experienceLevel !== undefined
          ? dto.experienceLevel
          : (existingTalent?.experienceLevel ?? null);
      const nextYearsExperience =
        dto.yearsExperience !== undefined
          ? dto.yearsExperience
          : (existingTalent?.yearsExperience ?? null);
      const nextIntroduction =
        dto.introduction !== undefined ? dto.introduction : (existingTalent?.introduction ?? null);
      const nextInterests =
        dto.showcaseInterests !== undefined
          ? Array.from(
              new Set(
                dto.showcaseInterests.map((item) => item.trim()).filter((item) => item.length > 0),
              ),
            )
          : (existingTalent?.showcaseInterests ?? []);

      const nextSkillCount =
        resolvedSkillIds !== undefined
          ? resolvedSkillIds.length
          : (existingTalent?.skills.length ?? 0);

      const commonStatus = existingCommon?.commonStatus ?? OnboardingProgressState.NOT_STARTED;
      const talentOnboardingStatus =
        existingTalent?.onboardingStatus ?? OnboardingProgressState.NOT_STARTED;
      const nextVisibility =
        dto.visibility !== undefined
          ? dto.visibility
          : (existingCommon?.visibility ?? ProfileVisibility.PRIVATE);

      if (
        (talentOnboardingStatus === OnboardingProgressState.COMPLETED ||
          nextVisibility === ProfileVisibility.PUBLIC) &&
        resolvedSkillIds !== undefined &&
        resolvedSkillIds.length === 0
      ) {
        throw new BadRequestException('Select at least one skill for your creator profile.');
      }

      const eligibility = evaluatePublicProfileEligibility({
        accountStatus: userRecord.status,
        emailVerified: userRecord.emailVerified,
        hasTalentRole,
        commonStatus,
        talentOnboardingStatus,
        displayName: nextDisplayName,
        username: nextUsername,
        country: nextCountry,
        primaryCategoryId: nextPrimaryCategoryId,
        experienceLevel: nextExperienceLevel,
        introduction: nextIntroduction,
        skillCount: nextSkillCount,
      });

      if (nextVisibility === ProfileVisibility.PUBLIC && !eligibility.isEligibleForPublic) {
        throw new BadRequestException(
          eligibility.missingRequirements[0] ??
            'Profile does not meet public visibility requirements yet.',
        );
      }

      const commonPatchRequested =
        dto.displayName !== undefined ||
        dto.username !== undefined ||
        dto.bio !== undefined ||
        dto.country !== undefined ||
        dto.stateRegion !== undefined ||
        dto.city !== undefined ||
        dto.websiteUrl !== undefined ||
        dto.visibility !== undefined;

      if (commonPatchRequested) {
        const nextCommonStatus =
          existingCommon?.commonStatus === OnboardingProgressState.COMPLETED
            ? OnboardingProgressState.COMPLETED
            : OnboardingProgressState.IN_PROGRESS;

        try {
          await tx.userProfile.upsert({
            where: { userId: authUser.id },
            update: {
              displayName: nextDisplayName,
              username: nextUsername,
              // Media URLs & asset links are managed strictly through MediaModule.
              avatarUrl: existingCommon?.avatarUrl ?? null,
              avatarAssetId: existingCommon?.avatarAssetId ?? null,
              coverUrl: existingCommon?.coverUrl ?? null,
              coverAssetId: existingCommon?.coverAssetId ?? null,
              bio: nextBio,
              country: nextCountry,
              stateRegion: nextStateRegion,
              city: nextCity,
              websiteUrl: nextWebsiteUrl,
              visibility: nextVisibility,
              commonStatus: nextCommonStatus,
            },
            create: {
              userId: authUser.id,
              displayName: nextDisplayName,
              username: nextUsername,
              avatarUrl: null,
              bio: nextBio,
              country: nextCountry,
              stateRegion: nextStateRegion,
              city: nextCity,
              websiteUrl: nextWebsiteUrl,
              visibility: ProfileVisibility.PRIVATE,
              commonStatus: OnboardingProgressState.IN_PROGRESS,
            },
          });
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw new ConflictException('This username is already taken.');
          }
          throw error;
        }
      }

      const talentPatchRequested =
        dto.primaryCategoryId !== undefined ||
        dto.additionalCategoryIds !== undefined ||
        dto.skillIds !== undefined ||
        dto.experienceLevel !== undefined ||
        dto.yearsExperience !== undefined ||
        dto.introduction !== undefined ||
        dto.showcaseInterests !== undefined;

      if (talentPatchRequested) {
        const nextTalentStatus =
          existingTalent?.onboardingStatus === OnboardingProgressState.COMPLETED
            ? OnboardingProgressState.COMPLETED
            : OnboardingProgressState.IN_PROGRESS;

        const savedTalent = await tx.talentProfile.upsert({
          where: { userId: authUser.id },
          update: {
            primaryCategoryId: nextPrimaryCategoryId,
            experienceLevel: nextExperienceLevel,
            yearsExperience: nextYearsExperience,
            introduction: nextIntroduction,
            showcaseInterests: nextInterests,
            onboardingStatus: nextTalentStatus,
          },
          create: {
            userId: authUser.id,
            primaryCategoryId: nextPrimaryCategoryId,
            experienceLevel: nextExperienceLevel,
            yearsExperience: nextYearsExperience,
            introduction: nextIntroduction,
            showcaseInterests: nextInterests,
            onboardingStatus: OnboardingProgressState.IN_PROGRESS,
          },
          select: { id: true },
        });

        if (resolvedAdditionalCategoryIds !== undefined) {
          await tx.talentProfileCategory.deleteMany({
            where: { talentProfileId: savedTalent.id },
          });
          if (resolvedAdditionalCategoryIds.length > 0) {
            await tx.talentProfileCategory.createMany({
              data: resolvedAdditionalCategoryIds.map((categoryId) => ({
                talentProfileId: savedTalent.id,
                categoryId,
              })),
              skipDuplicates: true,
            });
          }
        } else if (
          dto.primaryCategoryId !== undefined &&
          existingTalent &&
          existingTalent.additionalCategories.some((c) => c.categoryId === nextPrimaryCategoryId)
        ) {
          // Ensure primary category is never duplicated inside additional categories
          await tx.talentProfileCategory.deleteMany({
            where: {
              talentProfileId: savedTalent.id,
              categoryId: nextPrimaryCategoryId!,
            },
          });
        }

        if (resolvedSkillIds !== undefined) {
          await tx.talentProfileSkill.deleteMany({
            where: { talentProfileId: savedTalent.id },
          });
          if (resolvedSkillIds.length > 0) {
            await tx.talentProfileSkill.createMany({
              data: resolvedSkillIds.map((skillId) => ({
                talentProfileId: savedTalent.id,
                skillId,
              })),
              skipDuplicates: true,
            });
          }
        }
      }
    });

    return this.getMyProfile(authUser);
  }
}
