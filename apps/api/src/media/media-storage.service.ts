import * as crypto from 'node:crypto';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MediaResourceType } from '@prisma/client';
import type { EnvConfig } from '../config/env';
import {
  type SupportedAvatarMimeType,
  type SupportedMediaExtension,
  type SupportedMediaMimeType,
  validateAvatarImageUpload,
} from './magic-bytes.utils';

export interface AvatarUploadInput {
  userId: string;
  buffer: Buffer;
  declaredMimeType?: string;
}

export interface MediaUploadResult {
  url: string;
  provider: 'cloudinary' | 'disabled';
  publicId: string;
  mimeType: SupportedAvatarMimeType;
  sizeBytes: number;
  format?: string;
  width?: number;
  height?: number;
}

export interface SignedUploadAuthorization {
  provider: 'cloudinary';
  uploadUrl: string;
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  resourceType: 'image' | 'video';
}

export interface ProviderUploadResult {
  url: string;
  publicId: string;
  format?: string;
  width?: number;
  height?: number;
  durationSec?: number;
  bytes?: number;
}

export interface MediaStorageProvider {
  allowedUrlPrefix?: string;
  uploadAvatar?: (params: {
    userId: string;
    buffer: Buffer;
    mimeType: SupportedAvatarMimeType;
    extension: 'jpg' | 'png' | 'webp';
  }) => Promise<{ url: string; publicId: string }>;
  uploadAsset?: (params: {
    userId: string;
    folder: string;
    publicId: string;
    resourceType: MediaResourceType;
    buffer: Buffer;
    mimeType: SupportedMediaMimeType;
    extension: SupportedMediaExtension;
  }) => Promise<ProviderUploadResult>;
  createSignedUpload?: (params: {
    folder: string;
    publicId: string;
    resourceType: MediaResourceType;
  }) => Promise<SignedUploadAuthorization>;
  verifyUploadSignature?: (params: {
    publicId: string;
    version: string | number;
    signature: string;
  }) => boolean;
  deleteAsset?: (params: { publicId: string; resourceType: MediaResourceType }) => Promise<void>;
}

@Injectable()
export class MediaStorageService {
  private readonly logger = new Logger(MediaStorageService.name);
  private customProvider: MediaStorageProvider | null = null;

  constructor(private readonly configService: ConfigService<EnvConfig, true>) {}

  setProviderForTesting(provider: MediaStorageProvider | null): void {
    this.customProvider = provider;
  }

  getUploadCapabilities() {
    const provider = this.configService.get('MEDIA_STORAGE_PROVIDER', { infer: true });
    const maxAvatarBytes = this.configService.get('MAX_AVATAR_BYTES', { infer: true });
    const maxCoverBytes = this.configService.get('MAX_COVER_BYTES', { infer: true });
    const maxPortfolioImageBytes = this.configService.get('MAX_PORTFOLIO_IMAGE_BYTES', {
      infer: true,
    });
    const maxVideoBytes = this.configService.get('MAX_VIDEO_BYTES', { infer: true });
    const maxVideoDurationSeconds = this.configService.get('MAX_VIDEO_DURATION_SECONDS', {
      infer: true,
    });

    return {
      enabled: provider === 'cloudinary' || this.customProvider !== null,
      provider,
      maxBytes: maxAvatarBytes,
      limits: {
        PROFILE_AVATAR: {
          maxBytes: maxAvatarBytes,
          mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        },
        PROFILE_COVER: {
          maxBytes: maxCoverBytes,
          mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        },
        PORTFOLIO_PHOTO: {
          maxBytes: maxPortfolioImageBytes,
          mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        },
        PORTFOLIO_ARTWORK: {
          maxBytes: maxPortfolioImageBytes,
          mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        },
        GENERAL_TALENT: {
          maxBytes: maxPortfolioImageBytes,
          mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        },
        PORTFOLIO_VIDEO: {
          maxBytes: maxVideoBytes,
          maxDurationSeconds: maxVideoDurationSeconds,
          mimeTypes: ['video/mp4', 'video/webm'],
        },
      },
    };
  }

  private getCloudinaryCredentials(): { cloudName: string; apiKey: string; apiSecret: string } {
    const provider = this.configService.get('MEDIA_STORAGE_PROVIDER', { infer: true });
    if (provider === 'disabled') {
      throw new ServiceUnavailableException(
        'Cloud media storage is not configured in this environment.',
      );
    }

    const cloudName = this.configService.get('CLOUDINARY_CLOUD_NAME', { infer: true });
    const apiKey = this.configService.get('CLOUDINARY_API_KEY', { infer: true });
    const apiSecret = this.configService.get('CLOUDINARY_API_SECRET', { infer: true });

    if (!cloudName || !apiKey || !apiSecret) {
      throw new ServiceUnavailableException('Media storage credentials are not configured.');
    }

    return { cloudName, apiKey, apiSecret };
  }

  getExpectedSecureUrlPrefix(): string {
    if (this.customProvider?.allowedUrlPrefix) {
      return this.customProvider.allowedUrlPrefix;
    }
    const cloudName = this.configService.get('CLOUDINARY_CLOUD_NAME', { infer: true });
    return cloudName ? `https://res.cloudinary.com/${cloudName}/` : 'https://res.cloudinary.com/';
  }

  async createSignedUpload(params: {
    folder: string;
    publicId: string;
    resourceType: MediaResourceType;
  }): Promise<SignedUploadAuthorization> {
    if (this.customProvider?.createSignedUpload) {
      return this.customProvider.createSignedUpload(params);
    }

    const { cloudName, apiKey, apiSecret } = this.getCloudinaryCredentials();
    const timestamp = Math.floor(Date.now() / 1000);
    const cldResource = params.resourceType === MediaResourceType.VIDEO ? 'video' : 'image';

    // Sort parameters alphabetically for Cloudinary SHA-1 signature: folder, public_id, timestamp
    // Never include grayscale or colour-stripping transformations.
    const signatureBase = `folder=${params.folder}&public_id=${params.publicId}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash('sha1').update(signatureBase).digest('hex');

    return {
      provider: 'cloudinary',
      uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/${cldResource}/upload`,
      cloudName,
      apiKey,
      timestamp,
      signature,
      folder: params.folder,
      publicId: params.publicId,
      resourceType: cldResource,
    };
  }

  verifyUploadResponseSignature(params: {
    publicId: string;
    version: string | number;
    signature: string;
  }): boolean {
    if (this.customProvider?.verifyUploadSignature) {
      return this.customProvider.verifyUploadSignature(params);
    }

    const { apiSecret } = this.getCloudinaryCredentials();
    const expectedHex = crypto
      .createHash('sha1')
      .update(`public_id=${params.publicId}&version=${String(params.version)}${apiSecret}`)
      .digest('hex');

    const providedBuf = Buffer.from(params.signature.trim().toLowerCase(), 'utf8');
    const expectedBuf = Buffer.from(expectedHex.toLowerCase(), 'utf8');
    if (providedBuf.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(providedBuf, expectedBuf);
  }

  async uploadAvatar(input: AvatarUploadInput): Promise<MediaUploadResult> {
    const maxBytes = this.configService.get('MAX_AVATAR_BYTES', { infer: true });
    const validated = validateAvatarImageUpload({
      buffer: input.buffer,
      declaredMimeType: input.declaredMimeType,
      maxBytes,
    });

    if (this.customProvider?.uploadAvatar) {
      const stored = await this.customProvider.uploadAvatar({
        userId: input.userId,
        buffer: input.buffer,
        mimeType: validated.mimeType,
        extension: validated.extension,
      });
      return {
        ...stored,
        provider: 'cloudinary',
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
        format: validated.extension,
        width: validated.width,
        height: validated.height,
      };
    }

    const publicId = `avatar_${crypto.randomUUID()}`;
    const folder = `talent-hunt/avatars/${input.userId}`;
    const stored = await this.uploadAsset({
      userId: input.userId,
      folder,
      publicId,
      resourceType: MediaResourceType.IMAGE,
      buffer: input.buffer,
      mimeType: validated.mimeType,
      extension: validated.extension,
    });

    return {
      url: stored.url,
      publicId: stored.publicId,
      provider: 'cloudinary',
      mimeType: validated.mimeType,
      sizeBytes: stored.bytes ?? validated.sizeBytes,
      format: stored.format ?? validated.extension,
      width: stored.width ?? validated.width,
      height: stored.height ?? validated.height,
    };
  }

  async uploadAsset(params: {
    userId: string;
    folder: string;
    publicId: string;
    resourceType: MediaResourceType;
    buffer: Buffer;
    mimeType: SupportedMediaMimeType;
    extension: SupportedMediaExtension;
  }): Promise<ProviderUploadResult> {
    if (this.customProvider?.uploadAsset) {
      return this.customProvider.uploadAsset(params);
    }

    const { cloudName, apiKey, apiSecret } = this.getCloudinaryCredentials();
    const timestamp = Math.floor(Date.now() / 1000);
    const cldResource = params.resourceType === MediaResourceType.VIDEO ? 'video' : 'image';

    const signatureBase = `folder=${params.folder}&public_id=${params.publicId}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash('sha1').update(signatureBase).digest('hex');

    const formData = new FormData();
    const blob = new Blob([new Uint8Array(params.buffer)], { type: params.mimeType });
    formData.append('file', blob, `${params.publicId}.${params.extension}`);
    formData.append('api_key', apiKey);
    formData.append('timestamp', String(timestamp));
    formData.append('folder', params.folder);
    formData.append('public_id', params.publicId);
    formData.append('signature', signature);

    try {
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/${cldResource}/upload`,
        {
          method: 'POST',
          body: formData,
        },
      );

      if (!response.ok) {
        this.logger.error(`Cloudinary media upload failed (status=${response.status}).`);
        throw new ServiceUnavailableException(
          'Unable to upload media file right now. Please try again later.',
        );
      }

      const payload = (await response.json()) as {
        secure_url?: string;
        public_id?: string;
        format?: string;
        width?: number;
        height?: number;
        duration?: number;
        bytes?: number;
      };
      if (!payload.secure_url || !payload.public_id) {
        throw new ServiceUnavailableException('Invalid response received from media storage.');
      }

      return {
        url: payload.secure_url,
        publicId: payload.public_id,
        format: payload.format,
        width: payload.width,
        height: payload.height,
        durationSec: payload.duration,
        bytes: payload.bytes,
      };
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }
      this.logger.error('Cloudinary media upload encountered a network error.');
      throw new ServiceUnavailableException(
        'Unable to upload media file right now. Please try again later.',
      );
    }
  }

  async deleteAsset(params: { publicId: string; resourceType: MediaResourceType }): Promise<void> {
    if (this.customProvider?.deleteAsset) {
      await this.customProvider.deleteAsset(params);
      return;
    }

    const { cloudName, apiKey, apiSecret } = this.getCloudinaryCredentials();
    const timestamp = Math.floor(Date.now() / 1000);
    const cldResource = params.resourceType === MediaResourceType.VIDEO ? 'video' : 'image';

    const signatureBase = `public_id=${params.publicId}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash('sha1').update(signatureBase).digest('hex');

    const body = new URLSearchParams({
      public_id: params.publicId,
      timestamp: String(timestamp),
      api_key: apiKey,
      signature,
    });

    try {
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/${cldResource}/destroy`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
        },
      );

      if (!response.ok) {
        this.logger.warn(`Cloudinary media destroy returned status=${response.status}.`);
      }
    } catch {
      this.logger.warn('Cloudinary media destroy encountered a network error.');
    }
  }
}
