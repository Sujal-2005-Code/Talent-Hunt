import { apiFetch } from './api-client';
import type { MediaCategory } from './media-upload';
import type {
  AchievementTypeValue,
  AchievementVerificationStatusValue,
  BadgeCategoryValue,
} from './public-profiles';

export interface AchievementSupportingMedia {
  id: string;
  resourceType: 'IMAGE' | 'VIDEO';
  category: MediaCategory;
  mediaUrl: string;
  thumbnailUrl: string | null;
  mimeType: string;
  format: string | null;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
}

export interface AchievementVerificationAuditEntry {
  id: string;
  action: 'SUBMITTED_FOR_REVIEW' | 'MARKED_VERIFIED' | 'MARKED_REJECTED' | 'RESET_TO_UNVERIFIED';
  previousStatus: AchievementVerificationStatusValue;
  newStatus: AchievementVerificationStatusValue;
  notes: string | null;
  createdAt: string;
}

export interface OwnedAchievement {
  id: string;
  title: string;
  description: string | null;
  achievementType: AchievementTypeValue;
  issuingOrganization: string;
  issueDate: string;
  achievementUrl: string | null;
  visibility: 'PRIVATE' | 'PUBLIC';
  verificationStatus: AchievementVerificationStatusValue;
  verificationSubmittedAt: string | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
  supportingMedia: AchievementSupportingMedia | null;
  verificationHistory: AchievementVerificationAuditEntry[];
}

export interface BadgeCatalogItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  iconKey: string;
  imageUrl: string | null;
  category: BadgeCategoryValue;
  criteriaKey: string;
  criteriaSummary: string;
  allowMultiple: boolean;
}

export interface EarnedBadge {
  id: string;
  status: 'ACTIVE' | 'REVOKED' | 'ARCHIVED';
  awardReason: string | null;
  awardedAt: string;
  badge: BadgeCatalogItem;
  relatedAchievement: {
    id: string;
    title: string;
    verificationStatus: AchievementVerificationStatusValue;
  } | null;
}

export interface CreateAchievementPayload {
  title: string;
  description?: string | null;
  achievementType: AchievementTypeValue;
  issuingOrganization: string;
  issueDate: string;
  achievementUrl?: string | null;
  supportingMediaAssetId?: string | null;
  visibility?: 'PRIVATE' | 'PUBLIC';
}

export interface UpdateAchievementPayload {
  title?: string;
  description?: string | null;
  achievementType?: AchievementTypeValue;
  issuingOrganization?: string;
  issueDate?: string;
  achievementUrl?: string | null;
  supportingMediaAssetId?: string | null;
  visibility?: 'PRIVATE' | 'PUBLIC';
}

export async function fetchMyAchievements(): Promise<OwnedAchievement[]> {
  const response = await apiFetch<{
    success: true;
    data: { achievements: OwnedAchievement[] };
  }>('/api/achievements/me', { method: 'GET' });
  return response.data.achievements;
}

export async function createAchievement(
  payload: CreateAchievementPayload,
): Promise<OwnedAchievement> {
  const response = await apiFetch<{
    success: true;
    data: { achievement: OwnedAchievement };
  }>('/api/achievements', {
    method: 'POST',
    body: payload,
  });
  return response.data.achievement;
}

export async function updateAchievement(
  achievementId: string,
  payload: UpdateAchievementPayload,
): Promise<OwnedAchievement> {
  const response = await apiFetch<{
    success: true;
    data: { achievement: OwnedAchievement };
  }>(`/api/achievements/${encodeURIComponent(achievementId)}`, {
    method: 'PATCH',
    body: payload,
  });
  return response.data.achievement;
}

export async function updateAchievementVisibility(
  achievementId: string,
  visibility: 'PRIVATE' | 'PUBLIC',
): Promise<OwnedAchievement> {
  const response = await apiFetch<{
    success: true;
    data: { achievement: OwnedAchievement };
  }>(`/api/achievements/${encodeURIComponent(achievementId)}/visibility`, {
    method: 'PATCH',
    body: { visibility },
  });
  return response.data.achievement;
}

export async function deleteAchievement(
  achievementId: string,
): Promise<{ deleted: true; id: string; mediaDeleted: boolean }> {
  const response = await apiFetch<{
    success: true;
    data: { deleted: true; id: string; mediaDeleted: boolean };
  }>(`/api/achievements/${encodeURIComponent(achievementId)}`, {
    method: 'DELETE',
  });
  return response.data;
}

export async function submitAchievementForVerification(
  achievementId: string,
): Promise<OwnedAchievement> {
  const response = await apiFetch<{
    success: true;
    data: { achievement: OwnedAchievement };
  }>(`/api/achievements/${encodeURIComponent(achievementId)}/submit-verification`, {
    method: 'POST',
  });
  return response.data.achievement;
}

export async function fetchAvailableBadges(): Promise<BadgeCatalogItem[]> {
  const response = await apiFetch<{
    success: true;
    data: { badges: BadgeCatalogItem[] };
  }>('/api/badges', { method: 'GET' });
  return response.data.badges;
}

export async function fetchMyEarnedBadges(): Promise<EarnedBadge[]> {
  const response = await apiFetch<{
    success: true;
    data: { badges: EarnedBadge[] };
  }>('/api/badges/me', { method: 'GET' });
  return response.data.badges;
}
