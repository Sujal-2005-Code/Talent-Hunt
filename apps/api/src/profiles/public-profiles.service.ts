import { Injectable, NotFoundException } from '@nestjs/common';
import {
  AccountStatus,
  BadgeStatus,
  CertificateStatus,
  MediaProcessingStatus,
  OnboardingProgressState,
  ProfileVisibility,
  UserRole,
} from '@prisma/client';
import { RESERVED_USERNAMES } from '../onboarding/onboarding-status.utils';
import { PrismaService } from '../prisma/prisma.service';
import { buildPublicCreatorProfilePayload } from './profile-mapper.utils';
import type { PublicCreatorProfile } from './public-profile.types';

const USERNAME_REGEX = /^[a-z0-9_]{3,30}$/;

@Injectable()
export class PublicProfilesService {
  constructor(private readonly prisma: PrismaService) {}

  normalizeUsername(rawUsername: string): string {
    return rawUsername.trim().toLowerCase();
  }

  async getPublicProfileByUsername(rawUsername: string): Promise<PublicCreatorProfile> {
    const username = this.normalizeUsername(rawUsername);
    if (!USERNAME_REGEX.test(username) || RESERVED_USERNAMES.has(username)) {
      throw new NotFoundException('Public creator profile not found.');
    }

    const profile = await this.prisma.userProfile.findUnique({
      where: { username },
      select: {
        displayName: true,
        username: true,
        avatarUrl: true,
        coverUrl: true,
        bio: true,
        country: true,
        stateRegion: true,
        city: true,
        websiteUrl: true,
        visibility: true,
        commonStatus: true,
        user: {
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
            talentProfile: {
              select: {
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
            achievements: {
              where: {
                visibility: ProfileVisibility.PUBLIC,
              },
              orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
              select: {
                id: true,
                title: true,
                description: true,
                achievementType: true,
                issuingOrganization: true,
                issueDate: true,
                achievementUrl: true,
                visibility: true,
                verificationStatus: true,
                verifiedAt: true,
                createdAt: true,
                supportingMediaAsset: {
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
            earnedBadges: {
              where: {
                status: BadgeStatus.ACTIVE,
                badge: {
                  isActive: true,
                },
              },
              orderBy: [{ awardedAt: 'desc' }],
              select: {
                id: true,
                status: true,
                awardedAt: true,
                badge: {
                  select: {
                    slug: true,
                    name: true,
                    description: true,
                    iconKey: true,
                    imageUrl: true,
                    category: true,
                    criteriaSummary: true,
                    isActive: true,
                  },
                },
                relatedAchievement: {
                  select: {
                    title: true,
                    visibility: true,
                  },
                },
              },
            },
            receivedCompetitionCerts: {
              where: {
                status: CertificateStatus.ISSUED,
              },
              orderBy: [{ issuedAt: 'desc' }, { rankSnapshot: 'asc' }, { id: 'asc' }],
              select: {
                verificationCode: true,
                competitionTitleSnapshot: true,
                competitionSlugSnapshot: true,
                participantType: true,
                teamNameSnapshot: true,
                rankSnapshot: true,
                awardTitleSnapshot: true,
                issuedAt: true,
              },
            },
          },
        },
      },
    });

    if (!profile || !profile.username || !profile.displayName) {
      throw new NotFoundException('Public creator profile not found.');
    }

    if (profile.visibility !== ProfileVisibility.PUBLIC) {
      throw new NotFoundException('Public creator profile not found.');
    }

    if (profile.commonStatus !== OnboardingProgressState.COMPLETED) {
      throw new NotFoundException('Public creator profile not found.');
    }

    if (profile.user.status !== AccountStatus.ACTIVE || !profile.user.emailVerified) {
      throw new NotFoundException('Public creator profile not found.');
    }

    const hasTalentRole = profile.user.userRoles.some(
      (assignment) => assignment.role?.name === UserRole.TALENT,
    );
    if (!hasTalentRole) {
      throw new NotFoundException('Public creator profile not found.');
    }

    const talent = profile.user.talentProfile;
    if (
      !talent ||
      talent.onboardingStatus !== OnboardingProgressState.COMPLETED ||
      !talent.experienceLevel ||
      !talent.introduction
    ) {
      throw new NotFoundException('Public creator profile not found.');
    }

    return buildPublicCreatorProfilePayload({
      username: profile.username,
      displayName: profile.displayName,
      avatarUrl: profile.avatarUrl,
      coverUrl: profile.coverUrl ?? null,
      bio: profile.bio,
      country: profile.country,
      stateRegion: profile.stateRegion,
      city: profile.city,
      websiteUrl: profile.websiteUrl,
      talent: {
        experienceLevel: talent.experienceLevel,
        yearsExperience: talent.yearsExperience,
        introduction: talent.introduction,
        showcaseInterests: talent.showcaseInterests,
        primaryCategory: talent.primaryCategory,
        additionalCategories: talent.additionalCategories,
        skills: talent.skills,
      },
      portfolioItems: profile.user.portfolioItems ?? [],
      achievements: profile.user.achievements ?? [],
      earnedBadges: profile.user.earnedBadges ?? [],
      competitionCertificates: profile.user.receivedCompetitionCerts ?? [],
    });
  }
}
