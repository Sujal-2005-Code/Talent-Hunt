import * as crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  type Prisma,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import type { EnvConfig } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthorizeMediaUploadDto } from './dto/authorize-media-upload.dto';
import type { CompleteMediaUploadDto } from './dto/complete-media-upload.dto';
import { validateMediaBuffer, validateMediaHeaderSnippet } from './magic-bytes.utils';
import { MEDIA_CATEGORY_POLICIES } from './media.catalog';
import { buildMediaDeliveryVariants, type MediaDeliveryVariants } from './media-processing.utils';
import { MediaStorageService, type SignedUploadAuthorization } from './media-storage.service';

export interface MediaAssetResponse {
  id: string;
  resourceType: MediaResourceType;
  category: MediaCategory;
  provider: string;
  providerAssetId: string;
  secureUrl: string | null;
  thumbnailUrl: string | null;
  mimeType: string;
  format: string | null;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  status: MediaProcessingStatus;
  variants: MediaDeliveryVariants | null;
  createdAt: Date;
}

export interface AuthorizeMediaResponse {
  assetId: string;
  upload: SignedUploadAuthorization;
  constraints: {
    maxBytes: number;
    maxDurationSeconds?: number;
  };
}

@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<EnvConfig, true>,
    private readonly mediaStorageService: MediaStorageService,
  ) {}

  private getConfigSnapshot(): EnvConfig {
    return {
      NODE_ENV: this.configService.get('NODE_ENV', { infer: true }),
      PORT: this.configService.get('PORT', { infer: true }),
      FRONTEND_ORIGIN: this.configService.get('FRONTEND_ORIGIN', { infer: true }),
      DATABASE_URL: this.configService.get('DATABASE_URL', { infer: true }),
      COOKIE_NAME: this.configService.get('COOKIE_NAME', { infer: true }),
      COOKIE_DOMAIN: this.configService.get('COOKIE_DOMAIN', { infer: true }),
      COOKIE_SAMESITE: this.configService.get('COOKIE_SAMESITE', { infer: true }),
      SESSION_TTL_SECONDS: this.configService.get('SESSION_TTL_SECONDS', { infer: true }),
      EMAIL_PROVIDER: this.configService.get('EMAIL_PROVIDER', { infer: true }),
      EMAIL_FROM: this.configService.get('EMAIL_FROM', { infer: true }),
      SMTP_HOST: this.configService.get('SMTP_HOST', { infer: true }),
      SMTP_PORT: this.configService.get('SMTP_PORT', { infer: true }),
      SMTP_SECURE: this.configService.get('SMTP_SECURE', { infer: true }),
      SMTP_USER: this.configService.get('SMTP_USER', { infer: true }),
      SMTP_PASS: this.configService.get('SMTP_PASS', { infer: true }),
      EMAIL_VERIFICATION_TTL_SECONDS: this.configService.get('EMAIL_VERIFICATION_TTL_SECONDS', {
        infer: true,
      }),
      PASSWORD_RESET_TTL_SECONDS: this.configService.get('PASSWORD_RESET_TTL_SECONDS', {
        infer: true,
      }),
      AUTH_RATE_LIMIT_MAX_REQUESTS: this.configService.get('AUTH_RATE_LIMIT_MAX_REQUESTS', {
        infer: true,
      }),
      AUTH_RATE_LIMIT_WINDOW_SECONDS: this.configService.get('AUTH_RATE_LIMIT_WINDOW_SECONDS', {
        infer: true,
      }),
      MEDIA_STORAGE_PROVIDER: this.configService.get('MEDIA_STORAGE_PROVIDER', { infer: true }),
      CLOUDINARY_CLOUD_NAME: this.configService.get('CLOUDINARY_CLOUD_NAME', { infer: true }),
      CLOUDINARY_API_KEY: this.configService.get('CLOUDINARY_API_KEY', { infer: true }),
      CLOUDINARY_API_SECRET: this.configService.get('CLOUDINARY_API_SECRET', { infer: true }),
      MAX_AVATAR_BYTES: this.configService.get('MAX_AVATAR_BYTES', { infer: true }),
      MAX_COVER_BYTES: this.configService.get('MAX_COVER_BYTES', { infer: true }),
      MAX_PORTFOLIO_IMAGE_BYTES: this.configService.get('MAX_PORTFOLIO_IMAGE_BYTES', {
        infer: true,
      }),
      MAX_VIDEO_BYTES: this.configService.get('MAX_VIDEO_BYTES', { infer: true }),
      MAX_VIDEO_DURATION_SECONDS: this.configService.get('MAX_VIDEO_DURATION_SECONDS', {
        infer: true,
      }),
    };
  }

  private toAssetResponse(asset: {
    id: string;
    resourceType: MediaResourceType;
    category: MediaCategory;
    provider: string;
    providerAssetId: string;
    secureUrl: string | null;
    thumbnailUrl: string | null;
    mimeType: string;
    format: string | null;
    sizeBytes: number;
    width: number | null;
    height: number | null;
    durationSec: number | null;
    status: MediaProcessingStatus;
    createdAt: Date;
  }): MediaAssetResponse {
    return {
      id: asset.id,
      resourceType: asset.resourceType,
      category: asset.category,
      provider: asset.provider,
      providerAssetId: asset.providerAssetId,
      secureUrl: asset.secureUrl,
      thumbnailUrl: asset.thumbnailUrl,
      mimeType: asset.mimeType,
      format: asset.format,
      sizeBytes: asset.sizeBytes,
      width: asset.width,
      height: asset.height,
      durationSec: asset.durationSec,
      status: asset.status,
      variants:
        asset.secureUrl && asset.status === MediaProcessingStatus.READY
          ? buildMediaDeliveryVariants({
              secureUrl: asset.secureUrl,
              providerAssetId: asset.providerAssetId,
              resourceType: asset.resourceType,
              category: asset.category,
            })
          : null,
      createdAt: asset.createdAt,
    };
  }

  getCapabilities() {
    return this.mediaStorageService.getUploadCapabilities();
  }

  async authorizeUpload(
    authUser: SessionAuthenticatedUser,
    dto: AuthorizeMediaUploadDto,
  ): Promise<AuthorizeMediaResponse> {
    const capabilities = this.mediaStorageService.getUploadCapabilities();
    if (!capabilities.enabled) {
      throw new ServiceUnavailableException(
        'Cloud media storage is not configured in this environment.',
      );
    }

    const config = this.getConfigSnapshot();
    const policy = MEDIA_CATEGORY_POLICIES[dto.category];
    const maxBytes = policy.getMaxBytes(config);
    const maxDurationSeconds = policy.maxDurationSeconds?.(config);

    if (dto.sizeBytes > maxBytes) {
      const limitMb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
      throw new PayloadTooLargeException(
        `Media file exceeds the maximum allowed size of ${limitMb} MB.`,
      );
    }

    let headerBuffer: Buffer;
    try {
      headerBuffer = Buffer.from(dto.fileHeaderBase64, 'base64');
    } catch {
      throw new BadRequestException('Invalid file signature header.');
    }

    const validatedHeader = validateMediaHeaderSnippet({
      headerBuffer,
      declaredMimeType: dto.mimeType,
      expectedResourceType: policy.resourceType,
    });

    const folder = `talent-hunt/${policy.folderSegment}/${authUser.id}`;
    const publicId = crypto.randomUUID().replace(/-/g, '');
    const providerAssetId = `${folder}/${publicId}`;

    const pending = await this.prisma.mediaAsset.create({
      data: {
        ownerId: authUser.id,
        resourceType: policy.resourceType,
        category: dto.category,
        provider: 'cloudinary',
        providerAssetId,
        mimeType: validatedHeader.mimeType,
        format: validatedHeader.extension,
        sizeBytes: dto.sizeBytes,
        status: MediaProcessingStatus.PENDING_UPLOAD,
      },
      select: { id: true },
    });

    try {
      const upload = await this.mediaStorageService.createSignedUpload({
        folder,
        publicId,
        resourceType: policy.resourceType,
      });

      return {
        assetId: pending.id,
        upload,
        constraints: {
          maxBytes,
          ...(maxDurationSeconds !== undefined ? { maxDurationSeconds } : {}),
        },
      };
    } catch (error) {
      await this.prisma.mediaAsset.update({
        where: { id: pending.id },
        data: {
          status: MediaProcessingStatus.FAILED,
          failureReason: 'Unable to generate upload signature.',
        },
      });
      throw error;
    }
  }

  async completeUpload(
    authUser: SessionAuthenticatedUser,
    assetId: string,
    dto: CompleteMediaUploadDto,
  ): Promise<MediaAssetResponse> {
    const asset = await this.prisma.mediaAsset.findUnique({
      where: { id: assetId },
    });

    if (!asset || asset.status === MediaProcessingStatus.DELETED) {
      throw new NotFoundException('Media asset not found.');
    }

    if (asset.ownerId !== authUser.id) {
      throw new ForbiddenException('You do not have permission to access this media asset.');
    }

    if (asset.status === MediaProcessingStatus.READY) {
      throw new ConflictException('Media upload has already been completed.');
    }

    if (asset.status !== MediaProcessingStatus.PENDING_UPLOAD) {
      throw new BadRequestException('Media upload is no longer pending completion.');
    }

    if (dto.providerAssetId !== asset.providerAssetId) {
      throw new BadRequestException('Uploaded asset identifier does not match authorized upload.');
    }

    const expectedPrefix = this.mediaStorageService.getExpectedSecureUrlPrefix();
    if (
      !dto.secureUrl.startsWith(expectedPrefix) ||
      !dto.secureUrl.includes(asset.providerAssetId)
    ) {
      throw new BadRequestException('Forged or untrusted media delivery URL rejected.');
    }

    const validSignature = this.mediaStorageService.verifyUploadResponseSignature({
      publicId: asset.providerAssetId,
      version: dto.version,
      signature: dto.signature,
    });

    if (!validSignature) {
      await this.prisma.mediaAsset.update({
        where: { id: asset.id },
        data: {
          status: MediaProcessingStatus.FAILED,
          failureReason: 'Invalid upload signature.',
        },
      });
      throw new BadRequestException('Invalid Cloudinary upload signature.');
    }

    const config = this.getConfigSnapshot();
    const policy = MEDIA_CATEGORY_POLICIES[asset.category];
    const maxBytes = policy.getMaxBytes(config);

    if (dto.sizeBytes > maxBytes) {
      throw new PayloadTooLargeException('Uploaded file exceeds allowed category size limit.');
    }

    if (asset.resourceType === MediaResourceType.VIDEO && policy.maxDurationSeconds) {
      const maxDuration = policy.maxDurationSeconds(config);
      if (dto.durationSec !== undefined && dto.durationSec > maxDuration) {
        throw new BadRequestException(
          `Video duration exceeds the ${maxDuration}-second maximum limit.`,
        );
      }
    }

    const variants = buildMediaDeliveryVariants({
      secureUrl: dto.secureUrl,
      providerAssetId: asset.providerAssetId,
      resourceType: asset.resourceType,
      category: asset.category,
    });

    const { saved, replacedAsset } = await this.persistReadyAssetAndLinkProfile({
      assetId: asset.id,
      ownerId: authUser.id,
      category: asset.category,
      secureUrl: dto.secureUrl,
      thumbnailUrl: variants.thumbnailUrl,
      format: dto.format ?? asset.format,
      sizeBytes: dto.sizeBytes,
      width: dto.width ?? null,
      height: dto.height ?? null,
      durationSec: dto.durationSec ?? null,
    });

    if (replacedAsset) {
      await this.cleanupSupersededAsset(replacedAsset);
    }

    return this.toAssetResponse(saved);
  }

  async uploadMultipartAsset(
    authUser: SessionAuthenticatedUser,
    category: MediaCategory,
    file: { buffer: Buffer; mimetype?: string } | undefined,
  ): Promise<MediaAssetResponse> {
    if (!file) {
      throw new BadRequestException('Please choose a valid image or video file to upload.');
    }

    const policy = MEDIA_CATEGORY_POLICIES[category];
    if (!policy) {
      throw new BadRequestException('Unsupported media category.');
    }

    const capabilities = this.mediaStorageService.getUploadCapabilities();
    if (!capabilities.enabled) {
      throw new ServiceUnavailableException(
        'Cloud media storage is not configured in this environment.',
      );
    }

    const config = this.getConfigSnapshot();
    const maxBytes = policy.getMaxBytes(config);

    const validated = validateMediaBuffer({
      buffer: file.buffer,
      declaredMimeType: file.mimetype,
      expectedResourceType: policy.resourceType,
      maxBytes,
      requireDimensionsForFullFiles: false,
    });

    const folder = `talent-hunt/${policy.folderSegment}/${authUser.id}`;
    const publicId = crypto.randomUUID().replace(/-/g, '');
    const expectedProviderAssetId = `${folder}/${publicId}`;

    const pending = await this.prisma.mediaAsset.create({
      data: {
        ownerId: authUser.id,
        resourceType: policy.resourceType,
        category,
        provider: 'cloudinary',
        providerAssetId: expectedProviderAssetId,
        mimeType: validated.mimeType,
        format: validated.extension,
        sizeBytes: validated.sizeBytes,
        width: validated.width ?? null,
        height: validated.height ?? null,
        status: MediaProcessingStatus.PENDING_UPLOAD,
      },
      select: { id: true },
    });

    let stored;
    try {
      stored = await this.mediaStorageService.uploadAsset({
        userId: authUser.id,
        folder,
        publicId,
        resourceType: policy.resourceType,
        buffer: file.buffer,
        mimeType: validated.mimeType,
        extension: validated.extension,
      });
    } catch (error) {
      await this.prisma.mediaAsset.update({
        where: { id: pending.id },
        data: {
          status: MediaProcessingStatus.FAILED,
          failureReason: 'Storage provider upload failed.',
        },
      });
      throw error;
    }

    const expectedPrefix = this.mediaStorageService.getExpectedSecureUrlPrefix();
    if (!stored.url.startsWith(expectedPrefix)) {
      await this.prisma.mediaAsset.update({
        where: { id: pending.id },
        data: {
          status: MediaProcessingStatus.FAILED,
          failureReason: 'Untrusted provider response URL.',
        },
      });
      throw new ServiceUnavailableException('Invalid delivery URL returned by media storage.');
    }

    const resolvedProviderAssetId = stored.publicId || expectedProviderAssetId;
    if (
      policy.resourceType === MediaResourceType.VIDEO &&
      policy.maxDurationSeconds &&
      stored.durationSec !== undefined &&
      stored.durationSec > policy.maxDurationSeconds(config)
    ) {
      await this.mediaStorageService.deleteAsset({
        publicId: resolvedProviderAssetId,
        resourceType: policy.resourceType,
      });
      await this.prisma.mediaAsset.update({
        where: { id: pending.id },
        data: {
          status: MediaProcessingStatus.FAILED,
          failureReason: 'Video exceeds maximum allowed duration.',
        },
      });
      throw new BadRequestException(
        `Video duration exceeds the ${policy.maxDurationSeconds(config)}-second maximum limit.`,
      );
    }

    const variants = buildMediaDeliveryVariants({
      secureUrl: stored.url,
      providerAssetId: resolvedProviderAssetId,
      resourceType: policy.resourceType,
      category,
    });

    const { saved, replacedAsset } = await this.persistReadyAssetAndLinkProfile({
      assetId: pending.id,
      ownerId: authUser.id,
      category,
      providerAssetId: resolvedProviderAssetId,
      secureUrl: stored.url,
      thumbnailUrl: variants.thumbnailUrl,
      format: stored.format ?? validated.extension,
      sizeBytes: stored.bytes ?? validated.sizeBytes,
      width: stored.width ?? validated.width ?? null,
      height: stored.height ?? validated.height ?? null,
      durationSec: stored.durationSec ?? null,
    });

    if (replacedAsset) {
      await this.cleanupSupersededAsset(replacedAsset);
    }

    return this.toAssetResponse(saved);
  }

  private async persistReadyAssetAndLinkProfile(params: {
    assetId: string;
    ownerId: string;
    category: MediaCategory;
    providerAssetId?: string;
    secureUrl: string;
    thumbnailUrl: string;
    format: string | null;
    sizeBytes: number;
    width: number | null;
    height: number | null;
    durationSec: number | null;
  }) {
    return this.prisma.$transaction(async (tx) => {
      const saved = await tx.mediaAsset.update({
        where: { id: params.assetId },
        data: {
          ...(params.providerAssetId ? { providerAssetId: params.providerAssetId } : {}),
          secureUrl: params.secureUrl,
          thumbnailUrl: params.thumbnailUrl,
          format: params.format,
          sizeBytes: params.sizeBytes,
          width: params.width,
          height: params.height,
          durationSec: params.durationSec,
          status: MediaProcessingStatus.READY,
          failureReason: null,
        },
      });

      let replacedAsset: {
        id: string;
        providerAssetId: string;
        resourceType: MediaResourceType;
      } | null = null;

      if (
        params.category === MediaCategory.PROFILE_AVATAR ||
        params.category === MediaCategory.PROFILE_COVER
      ) {
        const existingProfile = await tx.userProfile.findUnique({
          where: { userId: params.ownerId },
          select: {
            avatarAssetId: true,
            coverAssetId: true,
          },
        });

        const previousAssetId =
          params.category === MediaCategory.PROFILE_AVATAR
            ? existingProfile?.avatarAssetId
            : existingProfile?.coverAssetId;

        if (previousAssetId && previousAssetId !== saved.id) {
          const prev = await tx.mediaAsset.findUnique({
            where: { id: previousAssetId },
            select: {
              id: true,
              providerAssetId: true,
              resourceType: true,
              status: true,
            },
          });
          if (prev && prev.status !== MediaProcessingStatus.DELETED) {
            replacedAsset = {
              id: prev.id,
              providerAssetId: prev.providerAssetId,
              resourceType: prev.resourceType,
            };
          }
        }

        const fieldUpdate =
          params.category === MediaCategory.PROFILE_AVATAR
            ? { avatarUrl: params.secureUrl, avatarAssetId: saved.id }
            : { coverUrl: params.secureUrl, coverAssetId: saved.id };

        await tx.userProfile.upsert({
          where: { userId: params.ownerId },
          update: fieldUpdate,
          create: {
            userId: params.ownerId,
            ...fieldUpdate,
          },
        });
      }

      return { saved, replacedAsset };
    });
  }

  private async cleanupSupersededAsset(asset: {
    id: string;
    providerAssetId: string;
    resourceType: MediaResourceType;
  }): Promise<void> {
    await this.mediaStorageService.deleteAsset({
      publicId: asset.providerAssetId,
      resourceType: asset.resourceType,
    });
    await this.prisma.mediaAsset.update({
      where: { id: asset.id },
      data: {
        status: MediaProcessingStatus.DELETED,
        deletedAt: new Date(),
      },
    });
  }

  async markUploadFailed(
    authUser: SessionAuthenticatedUser,
    assetId: string,
    reason?: string,
  ): Promise<{ id: string; status: MediaProcessingStatus }> {
    const asset = await this.prisma.mediaAsset.findUnique({
      where: { id: assetId },
      select: { id: true, ownerId: true, status: true },
    });

    if (!asset || asset.status === MediaProcessingStatus.DELETED) {
      throw new NotFoundException('Media asset not found.');
    }

    if (asset.ownerId !== authUser.id) {
      throw new ForbiddenException('You do not have permission to update this media asset.');
    }

    if (asset.status === MediaProcessingStatus.READY) {
      throw new ConflictException('Completed media uploads cannot be marked as failed.');
    }

    const updated = await this.prisma.mediaAsset.update({
      where: { id: asset.id },
      data: {
        status: MediaProcessingStatus.FAILED,
        failureReason: reason || 'Upload cancelled or failed.',
      },
      select: { id: true, status: true },
    });

    return updated;
  }

  async getMyAssets(
    authUser: SessionAuthenticatedUser,
    category?: MediaCategory,
  ): Promise<MediaAssetResponse[]> {
    const assets = await this.prisma.mediaAsset.findMany({
      where: {
        ownerId: authUser.id,
        status: MediaProcessingStatus.READY,
        ...(category ? { category } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });

    return assets.map((asset) => this.toAssetResponse(asset));
  }

  async getAssetById(
    authUser: SessionAuthenticatedUser,
    assetId: string,
  ): Promise<MediaAssetResponse> {
    const asset = await this.prisma.mediaAsset.findUnique({
      where: { id: assetId },
    });

    if (!asset || asset.status === MediaProcessingStatus.DELETED) {
      throw new NotFoundException('Media asset not found.');
    }

    if (asset.ownerId !== authUser.id) {
      throw new ForbiddenException('You do not have permission to access this media asset.');
    }

    return this.toAssetResponse(asset);
  }

  async deleteAsset(
    authUser: SessionAuthenticatedUser,
    assetId: string,
  ): Promise<{ deleted: true; id: string; clearedProfileField: 'avatar' | 'cover' | null }> {
    const deletionResult = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${assetId} FOR UPDATE`;

      const asset = await tx.mediaAsset.findUnique({
        where: { id: assetId },
        select: {
          id: true,
          ownerId: true,
          providerAssetId: true,
          resourceType: true,
          status: true,
          deletedAt: true,
        },
      });

      if (!asset || asset.status === MediaProcessingStatus.DELETED || asset.deletedAt != null) {
        throw new NotFoundException('Media asset not found.');
      }

      if (asset.ownerId !== authUser.id) {
        throw new ForbiddenException('You do not have permission to delete this media asset.');
      }

      const [
        portfolioReferenceCount,
        achievementReferenceCount,
        postReferenceCount,
        competitionBannerReferenceCount,
        competitionSubmissionReferenceCount,
        competitionSubmissionVersionReferenceCount,
      ] = await Promise.all([
        tx.portfolioItem?.count({
          where: { mediaAssetId: asset.id },
        }) ?? 0,
        tx.achievement?.count({
          where: { supportingMediaAssetId: asset.id },
        }) ?? 0,
        tx.postMedia?.count({
          where: {
            mediaAssetId: asset.id,
            post: { deletedAt: null },
          },
        }) ?? 0,
        tx.competition?.count({
          where: { bannerMediaId: asset.id },
        }) ?? 0,
        tx.competitionSubmissionMedia.count({
          where: { mediaAssetId: asset.id },
        }),
        tx.competitionSubmissionVersionMedia.count({
          where: { mediaAssetId: asset.id },
        }),
      ]);

      if (portfolioReferenceCount > 0) {
        throw new ConflictException(
          'This media asset is currently used in one or more portfolio items. Delete or update those portfolio items before deleting the asset.',
        );
      }

      if (achievementReferenceCount > 0) {
        throw new ConflictException(
          'This media asset is currently attached to one or more achievements. Remove or update those achievements before deleting the asset.',
        );
      }

      if (postReferenceCount > 0) {
        throw new ConflictException(
          'This media asset is currently attached to one or more active posts. Update or delete those posts before deleting the asset.',
        );
      }

      if (competitionBannerReferenceCount > 0) {
        throw new ConflictException(
          'This media asset is currently used as a competition banner. Remove or replace that competition banner before deleting the asset.',
        );
      }

      if (competitionSubmissionReferenceCount > 0) {
        throw new ConflictException(
          'This media asset is currently attached to one or more competition submissions. Remove or update those submissions before deleting the asset.',
        );
      }

      if (competitionSubmissionVersionReferenceCount > 0) {
        throw new ConflictException(
          'This media asset is referenced by a finalized competition submission version and cannot be deleted.',
        );
      }

      const previousStatus = asset.status;

      await tx.mediaAsset.update({
        where: { id: asset.id },
        data: {
          status: MediaProcessingStatus.DELETED,
          deletedAt: new Date(),
        },
      });

      const profile = await tx.userProfile.findUnique({
        where: { userId: authUser.id },
        select: { avatarAssetId: true, coverAssetId: true },
      });

      let clearedProfileField: 'avatar' | 'cover' | null = null;
      if (profile?.avatarAssetId === asset.id) {
        await tx.userProfile.update({
          where: { userId: authUser.id },
          data: { avatarUrl: null, avatarAssetId: null },
        });
        clearedProfileField = 'avatar';
      } else if (profile?.coverAssetId === asset.id) {
        await tx.userProfile.update({
          where: { userId: authUser.id },
          data: { coverUrl: null, coverAssetId: null },
        });
        clearedProfileField = 'cover';
      }

      return {
        id: asset.id,
        providerAssetId: asset.providerAssetId,
        resourceType: asset.resourceType,
        previousStatus,
        clearedProfileField,
      };
    });

    if (deletionResult.previousStatus === MediaProcessingStatus.READY) {
      await this.mediaStorageService.deleteAsset({
        publicId: deletionResult.providerAssetId,
        resourceType: deletionResult.resourceType,
      });
    }

    return {
      deleted: true,
      id: deletionResult.id,
      clearedProfileField: deletionResult.clearedProfileField,
    };
  }

  /**
   * Transactional MediaAsset lock contract for attachment workflows (e.g., competition submissions).
   * Must be called inside an active Prisma transaction (`tx`) before creating the reference row,
   * retaining the `FOR UPDATE` row lock until the enclosing transaction commits.
   */
  async lockReadyAssetForAttachment(
    tx: Prisma.TransactionClient,
    assetId: string,
    allowedOwnerIds: readonly string[],
  ): Promise<{
    id: string;
    ownerId: string;
    resourceType: MediaResourceType;
    category: MediaCategory;
    status: MediaProcessingStatus;
    deletedAt: Date | null;
  }> {
    await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${assetId} FOR UPDATE`;

    const asset = await tx.mediaAsset.findUnique({
      where: { id: assetId },
      select: {
        id: true,
        ownerId: true,
        resourceType: true,
        category: true,
        status: true,
        deletedAt: true,
      },
    });

    if (!asset || asset.status === MediaProcessingStatus.DELETED || asset.deletedAt != null) {
      throw new NotFoundException('Media asset not found.');
    }

    if (asset.status !== MediaProcessingStatus.READY) {
      throw new BadRequestException('Media asset is not ready for attachment.');
    }

    if (!allowedOwnerIds.includes(asset.ownerId)) {
      throw new ForbiddenException('You do not have permission to attach this media asset.');
    }

    return asset;
  }

  async deleteUnreferencedAssetById(assetId: string): Promise<boolean> {
    const deletionResult = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${assetId} FOR UPDATE`;

      const asset = await tx.mediaAsset.findUnique({
        where: { id: assetId },
        select: {
          id: true,
          providerAssetId: true,
          resourceType: true,
          status: true,
          deletedAt: true,
        },
      });

      if (!asset || asset.status === MediaProcessingStatus.DELETED || asset.deletedAt != null) {
        return null;
      }

      const [
        profileRefs,
        portfolioRefs,
        achievementRefs,
        postRefs,
        competitionBannerRefs,
        competitionSubmissionRefs,
        competitionSubmissionVersionRefs,
      ] = await Promise.all([
        tx.userProfile?.count({
          where: {
            OR: [{ avatarAssetId: asset.id }, { coverAssetId: asset.id }],
          },
        }) ?? 0,
        tx.portfolioItem?.count({
          where: { mediaAssetId: asset.id },
        }) ?? 0,
        tx.achievement?.count({
          where: { supportingMediaAssetId: asset.id },
        }) ?? 0,
        tx.postMedia?.count({
          where: {
            mediaAssetId: asset.id,
            post: { deletedAt: null },
          },
        }) ?? 0,
        tx.competition?.count({
          where: { bannerMediaId: asset.id },
        }) ?? 0,
        tx.competitionSubmissionMedia.count({
          where: { mediaAssetId: asset.id },
        }),
        tx.competitionSubmissionVersionMedia.count({
          where: { mediaAssetId: asset.id },
        }),
      ]);

      if (
        profileRefs > 0 ||
        portfolioRefs > 0 ||
        achievementRefs > 0 ||
        postRefs > 0 ||
        competitionBannerRefs > 0 ||
        competitionSubmissionRefs > 0 ||
        competitionSubmissionVersionRefs > 0
      ) {
        return null;
      }

      const previousStatus = asset.status;

      await tx.mediaAsset.update({
        where: { id: asset.id },
        data: {
          status: MediaProcessingStatus.DELETED,
          deletedAt: new Date(),
        },
      });

      return {
        providerAssetId: asset.providerAssetId,
        resourceType: asset.resourceType,
        previousStatus,
      };
    });

    if (!deletionResult) {
      return false;
    }

    if (deletionResult.previousStatus === MediaProcessingStatus.READY) {
      await this.mediaStorageService.deleteAsset({
        publicId: deletionResult.providerAssetId,
        resourceType: deletionResult.resourceType,
      });
    }

    return true;
  }

  async cleanupAbandonedPendingUploads(olderThanMinutes = 60): Promise<number> {
    const cutoff = new Date(Date.now() - olderThanMinutes * 60 * 1000);
    const result = await this.prisma.mediaAsset.updateMany({
      where: {
        status: MediaProcessingStatus.PENDING_UPLOAD,
        createdAt: { lt: cutoff },
      },
      data: {
        status: MediaProcessingStatus.FAILED,
        failureReason: 'Abandoned pending upload expired.',
      },
    });
    return result.count;
  }
}
