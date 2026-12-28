import type { Metadata } from 'next';
import { env } from './env';
import { EXPERIENCE_LEVELS, USERNAME_REGEX } from './validations/onboarding';

export type TalentExperienceLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'PROFESSIONAL';

export type AchievementTypeValue =
  | 'COMPETITION_WINNER'
  | 'COMPETITION_PARTICIPATION'
  | 'HACKATHON'
  | 'CERTIFICATE'
  | 'AWARD'
  | 'ACADEMIC_ACHIEVEMENT'
  | 'PROFESSIONAL_MILESTONE'
  | 'OTHER_RECOGNITION';

export type AchievementVerificationStatusValue =
  'UNVERIFIED' | 'PENDING_REVIEW' | 'VERIFIED' | 'REJECTED';

export type BadgeCategoryValue =
  'PORTFOLIO' | 'COMPETITION' | 'VERIFICATION' | 'SKILL_MASTERY' | 'PARTICIPATION';

export const ACHIEVEMENT_TYPE_LABELS: Record<AchievementTypeValue, string> = {
  COMPETITION_WINNER: 'Competition Winner',
  COMPETITION_PARTICIPATION: 'Competition Participation',
  HACKATHON: 'Hackathon',
  CERTIFICATE: 'Certificate',
  AWARD: 'Award',
  ACADEMIC_ACHIEVEMENT: 'Academic Achievement',
  PROFESSIONAL_MILESTONE: 'Professional Milestone',
  OTHER_RECOGNITION: 'Other Recognition',
};

export const BADGE_CATEGORY_LABELS: Record<BadgeCategoryValue, string> = {
  PORTFOLIO: 'Portfolio',
  COMPETITION: 'Competitions',
  VERIFICATION: 'Verified Trust',
  SKILL_MASTERY: 'Skills & Craft',
  PARTICIPATION: 'Participation',
};

export function formatAchievementType(type: AchievementTypeValue): string {
  return ACHIEVEMENT_TYPE_LABELS[type] ?? type;
}

export function formatBadgeCategory(category: BadgeCategoryValue): string {
  return BADGE_CATEGORY_LABELS[category] ?? category;
}

export function formatRecognitionDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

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
  achievementType: AchievementTypeValue;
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
  verificationStatus: AchievementVerificationStatusValue;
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
  category: BadgeCategoryValue;
  criteriaSummary: string;
  awardedAt: string;
  relatedAchievementTitle: string | null;
}

export interface PublicProfileCertificateItem {
  verificationCode: string;
  competitionTitle: string;
  competitionSlug: string;
  participantType: 'INDIVIDUAL' | 'TEAM';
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
    badges?: PublicBadgeItem[];
    certificates?: PublicProfileCertificateItem[];
  };
}

export function normalizePublicUsername(rawUsername: string): string {
  return rawUsername.trim().toLowerCase();
}

export function getInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) {
    return 'TH';
  }
  if (parts.length === 1) {
    return first.slice(0, 2).toUpperCase();
  }
  const last = parts[parts.length - 1] ?? first;
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

export function formatLocation(location: PublicCreatorProfile['location']): string | null {
  const parts = [location.city, location.stateRegion, location.country]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));

  if (parts.length === 0) {
    return null;
  }

  return Array.from(new Set(parts)).join(', ');
}

export function formatExperienceLevel(level: TalentExperienceLevel): string {
  const match = EXPERIENCE_LEVELS.find((entry) => entry.value === level);
  return match ? match.label : level;
}

export function isSafeHttpUrl(url: string | null): url is string {
  if (!url) {
    return false;
  }

  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function fetchPublicCreatorProfile(
  rawUsername: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PublicCreatorProfile | null> {
  const username = normalizePublicUsername(rawUsername);
  if (!USERNAME_REGEX.test(username)) {
    return null;
  }

  const baseUrl = env.NEXT_PUBLIC_API_URL.replace(/\/+$/, '');

  try {
    const response = await fetchImpl(
      `${baseUrl}/api/users/${encodeURIComponent(username)}/public-profile`,
      {
        method: 'GET',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
        },
      },
    );

    if (!response.ok) {
      return null;
    }

    const payload: unknown = await response.json();
    if (
      !payload ||
      typeof payload !== 'object' ||
      !('success' in payload) ||
      payload.success !== true ||
      !('data' in payload) ||
      !payload.data ||
      typeof payload.data !== 'object' ||
      !('profile' in payload.data) ||
      !payload.data.profile ||
      typeof payload.data.profile !== 'object'
    ) {
      return null;
    }

    return payload.data.profile as PublicCreatorProfile;
  } catch {
    return null;
  }
}

function truncateDescription(text: string, maxLength = 160): string {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (cleaned.length <= maxLength) {
    return cleaned;
  }
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

export function buildPublicProfileMetadata(profile: PublicCreatorProfile | null): Metadata {
  if (!profile) {
    return {
      title: 'Creator Profile Not Found | Talent Hunt',
      description: 'This Talent Hunt creator profile is unavailable or set to private.',
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  const canonicalUrl = `${appUrl}/u/${encodeURIComponent(profile.username)}`;
  const title = `${profile.displayName} (@${profile.username}) | Talent Hunt`;

  const rawDescription =
    profile.bio?.trim() ||
    (profile.talent.primaryCategory
      ? `${profile.displayName} — ${profile.talent.primaryCategory.name} creator on Talent Hunt. ${profile.talent.introduction}`
      : profile.talent.introduction);

  const description = truncateDescription(rawDescription);

  const images =
    profile.avatarUrl && isSafeHttpUrl(profile.avatarUrl)
      ? [
          {
            url: profile.avatarUrl,
            alt: `${profile.displayName} (@${profile.username}) profile photo`,
          },
        ]
      : undefined;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: 'profile',
      title,
      description,
      url: canonicalUrl,
      siteName: 'Talent Hunt',
      username: profile.username,
      ...(images ? { images } : {}),
    },
    twitter: {
      card: images ? 'summary_large_image' : 'summary',
      title,
      description,
      ...(images ? { images: images.map((item) => item.url) } : {}),
    },
  };
}
