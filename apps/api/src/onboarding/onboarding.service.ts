import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { MediaCategory, OnboardingProgressState, Prisma, UserRole } from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { MediaService } from '../media/media.service';
import { MediaStorageService } from '../media/media-storage.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CompleteOnboardingDto } from './dto/complete-onboarding.dto';
import type { UpdateCommonProfileDto } from './dto/update-common-profile.dto';
import type { UpdateRecruiterProfileDto } from './dto/update-recruiter-profile.dto';
import type { UpdateTalentProfileDto } from './dto/update-talent-profile.dto';
import { SHOWCASE_INTEREST_SUGGESTIONS } from './onboarding.catalog';
import { computeOnboardingCompletion, RESERVED_USERNAMES } from './onboarding-status.utils';

@Injectable()
export class OnboardingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mediaStorageService: MediaStorageService,
    @Optional() private readonly mediaService?: MediaService,
  ) {}

  async getCatalog() {
    const [categories, skills] = await Promise.all([
      this.prisma.talentCategory.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          slug: true,
          name: true,
          description: true,
          sortOrder: true,
        },
      }),
      this.prisma.skill.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          slug: true,
          name: true,
          categoryId: true,
        },
      }),
    ]);

    return {
      categories,
      skills,
      showcaseInterests: [...SHOWCASE_INTEREST_SUGGESTIONS],
      media: this.mediaStorageService.getUploadCapabilities(),
    };
  }

  async getStatus(authUser: SessionAuthenticatedUser) {
    const [userProfile, talentProfile, recruiterProfile] = await Promise.all([
      this.prisma.userProfile.findUnique({
        where: { userId: authUser.id },
        select: {
          commonStatus: true,
          commonCompletedAt: true,
          username: true,
          displayName: true,
        },
      }),
      this.prisma.talentProfile.findUnique({
        where: { userId: authUser.id },
        select: {
          onboardingStatus: true,
          completedAt: true,
        },
      }),
      this.prisma.recruiterProfile.findUnique({
        where: { userId: authUser.id },
        select: {
          onboardingStatus: true,
          completedAt: true,
        },
      }),
    ]);

    const summary = computeOnboardingCompletion({
      roles: authUser.roles,
      commonStatus: userProfile?.commonStatus,
      talentStatus: talentProfile?.onboardingStatus,
      recruiterStatus: recruiterProfile?.onboardingStatus,
    });

    return {
      userId: authUser.id,
      roles: authUser.roles,
      ...summary,
      commonCompletedAt: userProfile?.commonCompletedAt ?? null,
      talentCompletedAt: talentProfile?.completedAt ?? null,
      recruiterCompletedAt: recruiterProfile?.completedAt ?? null,
      hasUsername: Boolean(userProfile?.username),
      hasDisplayName: Boolean(userProfile?.displayName),
    };
  }

  async getProfile(authUser: SessionAuthenticatedUser) {
    const [userProfile, talentProfile, recruiterProfile, status] = await Promise.all([
      this.prisma.userProfile.findUnique({
        where: { userId: authUser.id },
        select: {
          displayName: true,
          username: true,
          avatarUrl: true,
          bio: true,
          country: true,
          stateRegion: true,
          city: true,
          websiteUrl: true,
          commonStatus: true,
          commonCompletedAt: true,
          updatedAt: true,
        },
      }),
      authUser.roles.includes(UserRole.TALENT)
        ? this.prisma.talentProfile.findUnique({
            where: { userId: authUser.id },
            select: {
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
          })
        : Promise.resolve(null),
      authUser.roles.includes(UserRole.RECRUITER)
        ? this.prisma.recruiterProfile.findUnique({
            where: { userId: authUser.id },
            select: {
              organizationName: true,
              organizationType: true,
              industry: true,
              organizationWebsite: true,
              recruitmentPurpose: true,
              organizationDescription: true,
              location: true,
              onboardingStatus: true,
              completedAt: true,
            },
          })
        : Promise.resolve(null),
      this.getStatus(authUser),
    ]);

    return {
      user: {
        id: authUser.id,
        fullName: authUser.fullName,
        email: authUser.email,
        roles: authUser.roles,
      },
      status,
      commonProfile: userProfile,
      talentProfile: talentProfile
        ? {
            primaryCategoryId: talentProfile.primaryCategoryId,
            additionalCategoryIds: talentProfile.additionalCategories.map((c) => c.categoryId),
            skillIds: talentProfile.skills.map((s) => s.skillId),
            experienceLevel: talentProfile.experienceLevel,
            yearsExperience: talentProfile.yearsExperience,
            introduction: talentProfile.introduction,
            showcaseInterests: talentProfile.showcaseInterests,
            onboardingStatus: talentProfile.onboardingStatus,
            completedAt: talentProfile.completedAt,
          }
        : null,
      recruiterProfile,
    };
  }

  async updateCommonProfile(authUser: SessionAuthenticatedUser, dto: UpdateCommonProfileDto) {
    if (dto.username !== undefined) {
      if (RESERVED_USERNAMES.has(dto.username)) {
        throw new BadRequestException('This username is reserved. Please choose another.');
      }

      const conflict = await this.prisma.userProfile.findFirst({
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

    const existing = await this.prisma.userProfile.findUnique({
      where: { userId: authUser.id },
    });

    const nextDisplayName =
      dto.displayName !== undefined ? dto.displayName : (existing?.displayName ?? null);
    const nextUsername = dto.username !== undefined ? dto.username : (existing?.username ?? null);
    const nextAvatarUrl =
      dto.avatarUrl !== undefined ? dto.avatarUrl : (existing?.avatarUrl ?? null);
    const nextBio = dto.bio !== undefined ? dto.bio : (existing?.bio ?? null);
    const nextCountry = dto.country !== undefined ? dto.country : (existing?.country ?? null);
    const nextStateRegion =
      dto.stateRegion !== undefined ? dto.stateRegion : (existing?.stateRegion ?? null);
    const nextCity = dto.city !== undefined ? dto.city : (existing?.city ?? null);
    const nextWebsiteUrl =
      dto.websiteUrl !== undefined ? dto.websiteUrl : (existing?.websiteUrl ?? null);

    const stillHasRequiredCommon = Boolean(nextDisplayName && nextUsername && nextCountry);
    const nextCommonStatus =
      existing?.commonStatus === OnboardingProgressState.COMPLETED && stillHasRequiredCommon
        ? OnboardingProgressState.COMPLETED
        : OnboardingProgressState.IN_PROGRESS;

    try {
      const saved = await this.prisma.userProfile.upsert({
        where: { userId: authUser.id },
        update: {
          displayName: nextDisplayName,
          username: nextUsername,
          avatarUrl: nextAvatarUrl,
          bio: nextBio,
          country: nextCountry,
          stateRegion: nextStateRegion,
          city: nextCity,
          websiteUrl: nextWebsiteUrl,
          commonStatus: nextCommonStatus,
        },
        create: {
          userId: authUser.id,
          displayName: nextDisplayName,
          username: nextUsername,
          avatarUrl: nextAvatarUrl,
          bio: nextBio,
          country: nextCountry,
          stateRegion: nextStateRegion,
          city: nextCity,
          websiteUrl: nextWebsiteUrl,
          commonStatus: OnboardingProgressState.IN_PROGRESS,
        },
        select: {
          displayName: true,
          username: true,
          avatarUrl: true,
          bio: true,
          country: true,
          stateRegion: true,
          city: true,
          websiteUrl: true,
          commonStatus: true,
          commonCompletedAt: true,
          updatedAt: true,
        },
      });

      return saved;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This username is already taken.');
      }
      throw error;
    }
  }

  async updateTalentProfile(authUser: SessionAuthenticatedUser, dto: UpdateTalentProfileDto) {
    if (!authUser.roles.includes(UserRole.TALENT)) {
      throw new ForbiddenException('You do not have the TALENT role.');
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.talentProfile.findUnique({
        where: { userId: authUser.id },
        include: {
          additionalCategories: { select: { categoryId: true } },
          skills: { select: { skillId: true } },
        },
      });

      const nextPrimaryCategoryId =
        dto.primaryCategoryId !== undefined
          ? dto.primaryCategoryId
          : (existing?.primaryCategoryId ?? null);

      if (dto.primaryCategoryId !== undefined) {
        const primaryCat = await tx.talentCategory.findFirst({
          where: { id: dto.primaryCategoryId, isActive: true },
          select: { id: true },
        });
        if (!primaryCat) {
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

      const nextExperienceLevel =
        dto.experienceLevel !== undefined
          ? dto.experienceLevel
          : (existing?.experienceLevel ?? null);
      const nextYearsExperience =
        dto.yearsExperience !== undefined
          ? dto.yearsExperience
          : (existing?.yearsExperience ?? null);
      const nextIntroduction =
        dto.introduction !== undefined ? dto.introduction : (existing?.introduction ?? null);
      const nextInterests =
        dto.showcaseInterests !== undefined
          ? Array.from(
              new Set(
                dto.showcaseInterests.map((item) => item.trim()).filter((item) => item.length > 0),
              ),
            )
          : (existing?.showcaseInterests ?? []);

      const nextStatus =
        existing?.onboardingStatus === OnboardingProgressState.COMPLETED
          ? OnboardingProgressState.COMPLETED
          : OnboardingProgressState.IN_PROGRESS;

      const profile = await tx.talentProfile.upsert({
        where: { userId: authUser.id },
        update: {
          primaryCategoryId: nextPrimaryCategoryId,
          experienceLevel: nextExperienceLevel,
          yearsExperience: nextYearsExperience,
          introduction: nextIntroduction,
          showcaseInterests: nextInterests,
          onboardingStatus: nextStatus,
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
      });

      if (resolvedAdditionalCategoryIds !== undefined) {
        await tx.talentProfileCategory.deleteMany({
          where: { talentProfileId: profile.id },
        });
        if (resolvedAdditionalCategoryIds.length > 0) {
          await tx.talentProfileCategory.createMany({
            data: resolvedAdditionalCategoryIds.map((categoryId) => ({
              talentProfileId: profile.id,
              categoryId,
            })),
            skipDuplicates: true,
          });
        }
      } else if (nextPrimaryCategoryId) {
        await tx.talentProfileCategory.deleteMany({
          where: { talentProfileId: profile.id, categoryId: nextPrimaryCategoryId },
        });
      }

      if (resolvedSkillIds !== undefined) {
        await tx.talentProfileSkill.deleteMany({
          where: { talentProfileId: profile.id },
        });
        if (resolvedSkillIds.length > 0) {
          await tx.talentProfileSkill.createMany({
            data: resolvedSkillIds.map((skillId) => ({
              talentProfileId: profile.id,
              skillId,
            })),
            skipDuplicates: true,
          });
        }
      }

      const refreshed = await tx.talentProfile.findUniqueOrThrow({
        where: { id: profile.id },
        select: {
          primaryCategoryId: true,
          experienceLevel: true,
          yearsExperience: true,
          introduction: true,
          showcaseInterests: true,
          onboardingStatus: true,
          completedAt: true,
          additionalCategories: { select: { categoryId: true } },
          skills: { select: { skillId: true } },
        },
      });

      return {
        primaryCategoryId: refreshed.primaryCategoryId,
        additionalCategoryIds: refreshed.additionalCategories.map((c) => c.categoryId),
        skillIds: refreshed.skills.map((s) => s.skillId),
        experienceLevel: refreshed.experienceLevel,
        yearsExperience: refreshed.yearsExperience,
        introduction: refreshed.introduction,
        showcaseInterests: refreshed.showcaseInterests,
        onboardingStatus: refreshed.onboardingStatus,
        completedAt: refreshed.completedAt,
      };
    });
  }

  async updateRecruiterProfile(authUser: SessionAuthenticatedUser, dto: UpdateRecruiterProfileDto) {
    if (!authUser.roles.includes(UserRole.RECRUITER)) {
      throw new ForbiddenException('You do not have the RECRUITER role.');
    }

    const existing = await this.prisma.recruiterProfile.findUnique({
      where: { userId: authUser.id },
    });

    const nextOrgName =
      dto.organizationName !== undefined
        ? dto.organizationName
        : (existing?.organizationName ?? null);
    const nextOrgType =
      dto.organizationType !== undefined
        ? dto.organizationType
        : (existing?.organizationType ?? null);
    const nextIndustry = dto.industry !== undefined ? dto.industry : (existing?.industry ?? null);
    const nextOrgWebsite =
      dto.organizationWebsite !== undefined
        ? dto.organizationWebsite
        : (existing?.organizationWebsite ?? null);
    const nextPurpose =
      dto.recruitmentPurpose !== undefined
        ? dto.recruitmentPurpose
        : (existing?.recruitmentPurpose ?? null);
    const nextDescription =
      dto.organizationDescription !== undefined
        ? dto.organizationDescription
        : (existing?.organizationDescription ?? null);
    const nextLocation = dto.location !== undefined ? dto.location : (existing?.location ?? null);

    const nextStatus =
      existing?.onboardingStatus === OnboardingProgressState.COMPLETED
        ? OnboardingProgressState.COMPLETED
        : OnboardingProgressState.IN_PROGRESS;

    return this.prisma.recruiterProfile.upsert({
      where: { userId: authUser.id },
      update: {
        organizationName: nextOrgName,
        organizationType: nextOrgType,
        industry: nextIndustry,
        organizationWebsite: nextOrgWebsite,
        recruitmentPurpose: nextPurpose,
        organizationDescription: nextDescription,
        location: nextLocation,
        onboardingStatus: nextStatus,
      },
      create: {
        userId: authUser.id,
        organizationName: nextOrgName,
        organizationType: nextOrgType,
        industry: nextIndustry,
        organizationWebsite: nextOrgWebsite,
        recruitmentPurpose: nextPurpose,
        organizationDescription: nextDescription,
        location: nextLocation,
        onboardingStatus: OnboardingProgressState.IN_PROGRESS,
      },
      select: {
        organizationName: true,
        organizationType: true,
        industry: true,
        organizationWebsite: true,
        recruitmentPurpose: true,
        organizationDescription: true,
        location: true,
        onboardingStatus: true,
        completedAt: true,
      },
    });
  }

  async completeOnboarding(authUser: SessionAuthenticatedUser, dto: CompleteOnboardingDto) {
    const section = dto.section ?? 'all';
    const hasTalent = authUser.roles.includes(UserRole.TALENT);
    const hasRecruiter = authUser.roles.includes(UserRole.RECRUITER);

    if (section === 'talent' && !hasTalent) {
      throw new ForbiddenException('You do not have the TALENT role.');
    }
    if (section === 'recruiter' && !hasRecruiter) {
      throw new ForbiddenException('You do not have the RECRUITER role.');
    }

    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      const common = await tx.userProfile.findUnique({
        where: { userId: authUser.id },
      });

      if (!common || !common.displayName || !common.username || !common.country) {
        throw new BadRequestException(
          'Complete your basic profile (display name, username, and country) before finishing onboarding.',
        );
      }

      if (common.commonStatus !== OnboardingProgressState.COMPLETED) {
        await tx.userProfile.update({
          where: { userId: authUser.id },
          data: {
            commonStatus: OnboardingProgressState.COMPLETED,
            commonCompletedAt: common.commonCompletedAt ?? now,
          },
        });
      }

      if ((section === 'talent' || section === 'all') && hasTalent) {
        const talent = await tx.talentProfile.findUnique({
          where: { userId: authUser.id },
          include: {
            skills: { select: { id: true } },
          },
        });

        if (
          !talent ||
          !talent.primaryCategoryId ||
          !talent.experienceLevel ||
          !talent.introduction ||
          talent.introduction.trim().length < 10 ||
          talent.skills.length === 0
        ) {
          throw new BadRequestException(
            'Complete your talent category, at least one skill, experience level, and introduction (10+ characters).',
          );
        }

        await tx.talentProfile.update({
          where: { userId: authUser.id },
          data: {
            onboardingStatus: OnboardingProgressState.COMPLETED,
            completedAt: talent.completedAt ?? now,
          },
        });
      }

      if ((section === 'recruiter' || section === 'all') && hasRecruiter) {
        const recruiter = await tx.recruiterProfile.findUnique({
          where: { userId: authUser.id },
        });

        if (
          !recruiter ||
          !recruiter.organizationName ||
          !recruiter.organizationType ||
          !recruiter.industry ||
          !recruiter.recruitmentPurpose ||
          !recruiter.location
        ) {
          throw new BadRequestException(
            'Complete your organization name, type, industry, location, and recruitment purpose.',
          );
        }

        await tx.recruiterProfile.update({
          where: { userId: authUser.id },
          data: {
            onboardingStatus: OnboardingProgressState.COMPLETED,
            completedAt: recruiter.completedAt ?? now,
          },
        });
      }
    });

    return this.getStatus(authUser);
  }

  async uploadAvatar(
    authUser: SessionAuthenticatedUser,
    file: { buffer: Buffer; mimetype?: string } | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('Please select a JPEG, PNG, or WebP image file to upload.');
    }

    if (this.mediaService) {
      const asset = await this.mediaService.uploadMultipartAsset(
        authUser,
        MediaCategory.PROFILE_AVATAR,
        file,
      );
      return {
        avatarUrl: asset.secureUrl ?? '',
        assetId: asset.id,
        provider: asset.provider,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
      };
    }

    const stored = await this.mediaStorageService.uploadAvatar({
      userId: authUser.id,
      buffer: file.buffer,
      declaredMimeType: file.mimetype,
    });

    const existing = await this.prisma.userProfile.findUnique({
      where: { userId: authUser.id },
      select: { commonStatus: true },
    });

    await this.prisma.userProfile.upsert({
      where: { userId: authUser.id },
      update: {
        avatarUrl: stored.url,
        ...(existing?.commonStatus === OnboardingProgressState.NOT_STARTED
          ? { commonStatus: OnboardingProgressState.IN_PROGRESS }
          : {}),
      },
      create: {
        userId: authUser.id,
        avatarUrl: stored.url,
        commonStatus: OnboardingProgressState.IN_PROGRESS,
      },
    });

    return {
      avatarUrl: stored.url,
      provider: stored.provider,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
    };
  }
}
