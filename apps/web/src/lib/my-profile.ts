import { apiFetch } from './api-client';
import type { PublicCreatorProfile, TalentExperienceLevel } from './public-profiles';
import type { BadgeCatalogItem, EarnedBadge, OwnedAchievement } from './recognition';

export type ProfileVisibility = 'PRIVATE' | 'PUBLIC';

export interface ProfileCatalogCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
}

export interface ProfileCatalogSkill {
  id: string;
  slug: string;
  name: string;
  categoryId: string | null;
}

export interface MyProfileData {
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
    commonStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  };
  talent: {
    primaryCategoryId: string | null;
    additionalCategoryIds: string[];
    skillIds: string[];
    experienceLevel: TalentExperienceLevel | null;
    yearsExperience: number | null;
    introduction: string | null;
    showcaseInterests: string[];
    onboardingStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  };
  eligibility: {
    isEligibleForPublic: boolean;
    missingRequirements: string[];
    publicProfilePath: string | null;
  };
  preview: PublicCreatorProfile | null;
  catalog: {
    categories: ProfileCatalogCategory[];
    skills: ProfileCatalogSkill[];
    showcaseInterests: string[];
  };
  achievements?: OwnedAchievement[];
  earnedBadges?: EarnedBadge[];
  availableBadges?: BadgeCatalogItem[];
}

export interface UpdateMyProfilePayload {
  displayName?: string;
  username?: string;
  bio?: string | null;
  country?: string;
  stateRegion?: string | null;
  city?: string | null;
  websiteUrl?: string | null;
  primaryCategoryId?: string;
  additionalCategoryIds?: string[];
  skillIds?: string[];
  experienceLevel?: TalentExperienceLevel;
  yearsExperience?: number | null;
  introduction?: string;
  showcaseInterests?: string[];
  visibility?: ProfileVisibility;
}

export async function fetchMyProfile(): Promise<MyProfileData> {
  const response = await apiFetch<{ success: true; data: MyProfileData }>('/api/profiles/me', {
    method: 'GET',
    cache: 'no-store',
  });
  return response.data;
}

export async function patchMyProfile(payload: UpdateMyProfilePayload): Promise<MyProfileData> {
  const response = await apiFetch<{ success: true; data: MyProfileData }>('/api/profiles/me', {
    method: 'PATCH',
    body: payload,
  });
  return response.data;
}
