import type {
  AchievementType,
  AchievementVerificationStatus,
  BadgeCategory,
  CompetitionRegistrationType,
  TalentExperienceLevel,
} from '@prisma/client';

export interface PublicProfileCategory {
  slug: string;
  name: string;
}

export interface PublicProfileSkill {
  slug: string;
  name: string;
}

export interface PublicPortfolioItem {
  id: string;
  title: string;
  description: string | null;
  mediaType: 'IMAGE' | 'VIDEO';
  mediaUrl: string;
  thumbnailUrl: string | null;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  category: PublicProfileCategory | null;
  tags: string[];
  sortOrder: number;
  createdAt: string;
}

export interface PublicAchievementItem {
  id: string;
  title: string;
  description: string | null;
  achievementType: AchievementType;
  issuingOrganization: string;
  issueDate: string;
  achievementUrl: string | null;
  supportingMedia: {
    mediaType: 'IMAGE' | 'VIDEO';
    mediaUrl: string;
    thumbnailUrl: string | null;
    width: number | null;
    height: number | null;
    durationSec: number | null;
  } | null;
  verificationStatus: AchievementVerificationStatus;
  verifiedAt: string | null;
  createdAt: string;
}

export interface PublicBadgeItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  iconKey: string;
  imageUrl: string | null;
  category: BadgeCategory;
  criteriaSummary: string;
  awardedAt: string;
  relatedAchievementTitle: string | null;
}

export interface PublicProfileCertificateItem {
  verificationCode: string;
  competitionTitle: string;
  competitionSlug: string;
  participantType: CompetitionRegistrationType;
  teamName: string | null;
  rank: number;
  awardTitle: string | null;
  issuedAt: string;
}

export interface PublicCreatorProfile {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  bio: string | null;
  location: {
    country: string | null;
    stateRegion: string | null;
    city: string | null;
  };
  websiteUrl: string | null;
  talent: {
    primaryCategory: PublicProfileCategory | null;
    additionalCategories: PublicProfileCategory[];
    skills: PublicProfileSkill[];
    experienceLevel: TalentExperienceLevel;
    yearsExperience: number | null;
    introduction: string;
    showcaseInterests: string[];
  };
  portfolio: {
    items: PublicPortfolioItem[];
  };
  achievements: {
    items: PublicAchievementItem[];
    badges: PublicBadgeItem[];
    certificates?: PublicProfileCertificateItem[];
  };
}
