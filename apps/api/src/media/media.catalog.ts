import { MediaCategory, MediaResourceType } from '@prisma/client';
import type { EnvConfig } from '../config/env';

export interface MediaCategoryPolicy {
  category: MediaCategory;
  resourceType: MediaResourceType;
  folderSegment: string;
  allowedMimeTypes: readonly string[];
  getMaxBytes: (config: EnvConfig) => number;
  maxDurationSeconds?: (config: EnvConfig) => number;
}

export const SUPPORTED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const SUPPORTED_VIDEO_MIME_TYPES = ['video/mp4', 'video/webm'] as const;

export const MEDIA_CATEGORY_POLICIES: Record<MediaCategory, MediaCategoryPolicy> = {
  [MediaCategory.PROFILE_AVATAR]: {
    category: MediaCategory.PROFILE_AVATAR,
    resourceType: MediaResourceType.IMAGE,
    folderSegment: 'avatars',
    allowedMimeTypes: SUPPORTED_IMAGE_MIME_TYPES,
    getMaxBytes: (cfg) => cfg.MAX_AVATAR_BYTES,
  },
  [MediaCategory.PROFILE_COVER]: {
    category: MediaCategory.PROFILE_COVER,
    resourceType: MediaResourceType.IMAGE,
    folderSegment: 'covers',
    allowedMimeTypes: SUPPORTED_IMAGE_MIME_TYPES,
    getMaxBytes: (cfg) => cfg.MAX_COVER_BYTES,
  },
  [MediaCategory.PORTFOLIO_PHOTO]: {
    category: MediaCategory.PORTFOLIO_PHOTO,
    resourceType: MediaResourceType.IMAGE,
    folderSegment: 'portfolio/photos',
    allowedMimeTypes: SUPPORTED_IMAGE_MIME_TYPES,
    getMaxBytes: (cfg) => cfg.MAX_PORTFOLIO_IMAGE_BYTES,
  },
  [MediaCategory.PORTFOLIO_ARTWORK]: {
    category: MediaCategory.PORTFOLIO_ARTWORK,
    resourceType: MediaResourceType.IMAGE,
    folderSegment: 'portfolio/artwork',
    allowedMimeTypes: SUPPORTED_IMAGE_MIME_TYPES,
    getMaxBytes: (cfg) => cfg.MAX_PORTFOLIO_IMAGE_BYTES,
  },
  [MediaCategory.GENERAL_TALENT]: {
    category: MediaCategory.GENERAL_TALENT,
    resourceType: MediaResourceType.IMAGE,
    folderSegment: 'talent',
    allowedMimeTypes: SUPPORTED_IMAGE_MIME_TYPES,
    getMaxBytes: (cfg) => cfg.MAX_PORTFOLIO_IMAGE_BYTES,
  },
  [MediaCategory.PORTFOLIO_VIDEO]: {
    category: MediaCategory.PORTFOLIO_VIDEO,
    resourceType: MediaResourceType.VIDEO,
    folderSegment: 'portfolio/videos',
    allowedMimeTypes: SUPPORTED_VIDEO_MIME_TYPES,
    getMaxBytes: (cfg) => cfg.MAX_VIDEO_BYTES,
    maxDurationSeconds: (cfg) => cfg.MAX_VIDEO_DURATION_SECONDS,
  },
};
