import {
  AccountStatus,
  AchievementType,
  AchievementVerificationStatus,
  BadgeCategory,
  BadgeStatus,
  CertificateStatus,
  CompetitionRegistrationType,
  MediaProcessingStatus,
  MediaResourceType,
  OnboardingProgressState,
  ProfileVisibility,
  TalentExperienceLevel,
} from '@prisma/client';
import type {
  PublicAchievementItem,
  PublicBadgeItem,
  PublicCreatorProfile,
  PublicPortfolioItem,
  PublicProfileCategory,
  PublicProfileCertificateItem,
  PublicProfileSkill,
} from './public-profile.types';

export interface PublicPortfolioMapperItem {
  id: string;
  title: string;
  description: string | null;
  tags: readonly string[];
  visibility: ProfileVisibility;
  sortOrder: number;
  createdAt: Date;
  category: { slug: string; name: string; isActive: boolean } | null;
  mediaAsset: {
    resourceType: MediaResourceType;
    secureUrl: string | null;
    thumbnailUrl: string | null;
    width: number | null;
    height: number | null;
    durationSec: number | null;
    status: MediaProcessingStatus;
  };
}

export interface PublicAchievementMapperItem {
  id: string;
  title: string;
  description: string | null;
  achievementType: AchievementType;
  issuingOrganization: string;
  issueDate: Date;
  achievementUrl: string | null;
  visibility: ProfileVisibility;
  verificationStatus: AchievementVerificationStatus;
  verifiedAt: Date | null;
  createdAt: Date;
  supportingMediaAsset: {
    resourceType: MediaResourceType;
    secureUrl: string | null;
    thumbnailUrl: string | null;
    width: number | null;
    height: number | null;
    durationSec: number | null;
    status: MediaProcessingStatus;
  } | null;
}

export interface PublicBadgeMapperItem {
  id: string;
  status: BadgeStatus;
  awardedAt: Date;
  badge: {
    slug: string;
    name: string;
    description: string;
    iconKey: string;
    imageUrl: string | null;
    category: BadgeCategory;
    criteriaSummary: string;
    isActive: boolean;
  };
  relatedAchievement: {
    title: string;
    visibility: ProfileVisibility;
  } | null;
}

export interface PublicCertificateMapperItem {
  id?: string;
  status?: CertificateStatus;
  verificationCode: string;
  competitionTitleSnapshot: string;
  competitionSlugSnapshot: string;
  participantType: CompetitionRegistrationType;
  teamNameSnapshot: string | null;
  rankSnapshot: number;
  awardTitleSnapshot: string | null;
  issuedAt: Date;
}

export interface PublicProfileMapperInput {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  coverUrl?: string | null;
  bio: string | null;
  country: string | null;
  stateRegion: string | null;
  city: string | null;
  websiteUrl: string | null;
  talent: {
    experienceLevel: TalentExperienceLevel;
    yearsExperience: number | null;
    introduction: string;
    showcaseInterests: readonly string[];
    primaryCategory: { slug: string; name: string; isActive: boolean } | null;
    additionalCategories: ReadonlyArray<{
      category: { slug: string; name: string; isActive: boolean } | null;
    }>;
    skills: ReadonlyArray<{
      skill: { slug: string; name: string; isActive: boolean } | null;
    }>;
  };
  portfolioItems?: ReadonlyArray<PublicPortfolioMapperItem>;
  achievements?: ReadonlyArray<PublicAchievementMapperItem>;
  earnedBadges?: ReadonlyArray<PublicBadgeMapperItem>;
  competitionCertificates?: ReadonlyArray<PublicCertificateMapperItem>;
}

export function buildPublicCreatorProfilePayload(
  input: PublicProfileMapperInput,
): PublicCreatorProfile {
  const primaryCategory: PublicProfileCategory | null =
    input.talent.primaryCategory && input.talent.primaryCategory.isActive
      ? {
          slug: input.talent.primaryCategory.slug,
          name: input.talent.primaryCategory.name,
        }
      : null;

  const seenCategorySlugs = new Set<string>(primaryCategory ? [primaryCategory.slug] : []);
  const additionalCategories: PublicProfileCategory[] = [];
  for (const item of input.talent.additionalCategories) {
    const cat = item.category;
    if (!cat || !cat.isActive || seenCategorySlugs.has(cat.slug)) {
      continue;
    }
    seenCategorySlugs.add(cat.slug);
    additionalCategories.push({
      slug: cat.slug,
      name: cat.name,
    });
  }

  const seenSkillSlugs = new Set<string>();
  const skills: PublicProfileSkill[] = [];
  for (const item of input.talent.skills) {
    const skill = item.skill;
    if (!skill || !skill.isActive || seenSkillSlugs.has(skill.slug)) {
      continue;
    }
    seenSkillSlugs.add(skill.slug);
    skills.push({
      slug: skill.slug,
      name: skill.name,
    });
  }

  const publicPortfolioItems: PublicPortfolioItem[] = (input.portfolioItems ?? [])
    .filter(
      (item) =>
        item.visibility === ProfileVisibility.PUBLIC &&
        item.mediaAsset.status === MediaProcessingStatus.READY &&
        Boolean(item.mediaAsset.secureUrl),
    )
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.getTime() - b.createdAt.getTime())
    .map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description ?? null,
      mediaType: item.mediaAsset.resourceType === MediaResourceType.VIDEO ? 'VIDEO' : 'IMAGE',
      mediaUrl: item.mediaAsset.secureUrl ?? '',
      thumbnailUrl: item.mediaAsset.thumbnailUrl ?? null,
      width: item.mediaAsset.width ?? null,
      height: item.mediaAsset.height ?? null,
      durationSec: item.mediaAsset.durationSec ?? null,
      category:
        item.category && item.category.isActive
          ? { slug: item.category.slug, name: item.category.name }
          : null,
      tags: [...item.tags],
      sortOrder: item.sortOrder,
      createdAt: item.createdAt.toISOString(),
    }));

  const publicAchievements: PublicAchievementItem[] = (input.achievements ?? [])
    .filter((item) => item.visibility === ProfileVisibility.PUBLIC)
    .slice()
    .sort(
      (a, b) =>
        b.issueDate.getTime() - a.issueDate.getTime() ||
        b.createdAt.getTime() - a.createdAt.getTime(),
    )
    .map((item) => {
      const asset = item.supportingMediaAsset;
      const supportingMedia =
        asset && asset.status === MediaProcessingStatus.READY && asset.secureUrl
          ? {
              mediaType: (asset.resourceType === MediaResourceType.VIDEO ? 'VIDEO' : 'IMAGE') as
                'IMAGE' | 'VIDEO',
              mediaUrl: asset.secureUrl,
              thumbnailUrl: asset.thumbnailUrl ?? null,
              width: asset.width ?? null,
              height: asset.height ?? null,
              durationSec: asset.durationSec ?? null,
            }
          : null;

      return {
        id: item.id,
        title: item.title,
        description: item.description ?? null,
        achievementType: item.achievementType,
        issuingOrganization: item.issuingOrganization,
        issueDate: item.issueDate.toISOString(),
        achievementUrl: item.achievementUrl ?? null,
        supportingMedia,
        verificationStatus: item.verificationStatus,
        verifiedAt: item.verifiedAt ? item.verifiedAt.toISOString() : null,
        createdAt: item.createdAt.toISOString(),
      };
    });

  const publicBadges: PublicBadgeItem[] = (input.earnedBadges ?? [])
    .filter((entry) => entry.status === BadgeStatus.ACTIVE && entry.badge.isActive)
    .slice()
    .sort((a, b) => b.awardedAt.getTime() - a.awardedAt.getTime())
    .map((entry) => ({
      id: entry.id,
      slug: entry.badge.slug,
      name: entry.badge.name,
      description: entry.badge.description,
      iconKey: entry.badge.iconKey,
      imageUrl: entry.badge.imageUrl ?? null,
      category: entry.badge.category,
      criteriaSummary: entry.badge.criteriaSummary,
      awardedAt: entry.awardedAt.toISOString(),
      relatedAchievementTitle:
        entry.relatedAchievement && entry.relatedAchievement.visibility === ProfileVisibility.PUBLIC
          ? entry.relatedAchievement.title
          : null,
    }));

  const publicCertificates: PublicProfileCertificateItem[] = (input.competitionCertificates ?? [])
    .filter((cert) => cert.status === undefined || cert.status === CertificateStatus.ISSUED)
    .slice()
    .sort((a, b) => {
      const issuedDiff = b.issuedAt.getTime() - a.issuedAt.getTime();
      if (issuedDiff !== 0) {
        return issuedDiff;
      }
      const rankDiff = a.rankSnapshot - b.rankSnapshot;
      if (rankDiff !== 0) {
        return rankDiff;
      }
      return (a.id ?? a.verificationCode).localeCompare(b.id ?? b.verificationCode);
    })
    .map((cert) => ({
      verificationCode: cert.verificationCode,
      competitionTitle: cert.competitionTitleSnapshot,
      competitionSlug: cert.competitionSlugSnapshot,
      participantType: cert.participantType,
      teamName: cert.teamNameSnapshot ?? null,
      rank: cert.rankSnapshot,
      awardTitle: cert.awardTitleSnapshot ?? null,
      issuedAt: cert.issuedAt.toISOString(),
    }));

  return {
    username: input.username,
    displayName: input.displayName,
    avatarUrl: input.avatarUrl ?? null,
    coverUrl: input.coverUrl ?? null,
    bio: input.bio ?? null,
    location: {
      country: input.country ?? null,
      stateRegion: input.stateRegion ?? null,
      city: input.city ?? null,
    },
    websiteUrl: input.websiteUrl ?? null,
    talent: {
      primaryCategory,
      additionalCategories,
      skills,
      experienceLevel: input.talent.experienceLevel,
      yearsExperience: input.talent.yearsExperience ?? null,
      introduction: input.talent.introduction,
      showcaseInterests: [...input.talent.showcaseInterests],
    },
    portfolio: {
      items: publicPortfolioItems,
    },
    achievements: {
      items: publicAchievements,
      badges: publicBadges,
      certificates: publicCertificates,
    },
  };
}

export interface PublicProfileEligibilityResult {
  isEligibleForPublic: boolean;
  missingRequirements: string[];
}

export function evaluatePublicProfileEligibility(params: {
  accountStatus: AccountStatus;
  emailVerified: boolean;
  hasTalentRole: boolean;
  commonStatus: OnboardingProgressState | null | undefined;
  talentOnboardingStatus: OnboardingProgressState | null | undefined;
  displayName: string | null | undefined;
  username: string | null | undefined;
  country: string | null | undefined;
  primaryCategoryId: string | null | undefined;
  experienceLevel: TalentExperienceLevel | null | undefined;
  introduction: string | null | undefined;
  skillCount: number;
}): PublicProfileEligibilityResult {
  const missingRequirements: string[] = [];

  if (params.accountStatus !== AccountStatus.ACTIVE || !params.emailVerified) {
    missingRequirements.push('Your account must be email-verified and active.');
  }

  if (!params.hasTalentRole) {
    missingRequirements.push('Only creator accounts with the TALENT role can publish a profile.');
  }

  if (params.commonStatus !== OnboardingProgressState.COMPLETED) {
    missingRequirements.push('Complete common profile onboarding before publishing.');
  }

  if (params.talentOnboardingStatus !== OnboardingProgressState.COMPLETED) {
    missingRequirements.push('Complete talent onboarding before publishing.');
  }

  if (!params.displayName?.trim() || !params.username?.trim() || !params.country?.trim()) {
    missingRequirements.push('Display name, username, and country are required.');
  }

  if (
    !params.primaryCategoryId ||
    !params.experienceLevel ||
    !params.introduction ||
    params.introduction.trim().length < 10 ||
    params.skillCount < 1
  ) {
    missingRequirements.push(
      'Primary category, at least one skill, experience level, and introduction (10+ characters) are required.',
    );
  }

  return {
    isEligibleForPublic: missingRequirements.length === 0,
    missingRequirements,
  };
}
