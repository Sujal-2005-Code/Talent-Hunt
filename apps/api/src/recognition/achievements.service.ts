import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AchievementType,
  AchievementVerificationAction,
  AchievementVerificationStatus,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  ProfileVisibility,
  type Prisma,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import { BadgesService } from './badges.service';
import type { CreateAchievementDto } from './dto/create-achievement.dto';
import type { UpdateAchievementDto } from './dto/update-achievement.dto';
import type { UpdateAchievementVisibilityDto } from './dto/update-achievement-visibility.dto';
import type { VerifyAchievementDto } from './dto/verify-achievement.dto';

export interface AchievementSupportingMediaResponse {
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

export interface AchievementVerificationAuditItemResponse {
  id: string;
  action: AchievementVerificationAction;
  previousStatus: AchievementVerificationStatus;
  newStatus: AchievementVerificationStatus;
  notes: string | null;
  createdAt: string;
}

export interface OwnedAchievementResponse {
  id: string;
  title: string;
  description: string | null;
  achievementType: AchievementType;
  issuingOrganization: string;
  issueDate: string;
  achievementUrl: string | null;
  visibility: ProfileVisibility;
  verificationStatus: AchievementVerificationStatus;
  verificationSubmittedAt: string | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
  supportingMedia: AchievementSupportingMediaResponse | null;
  verificationHistory: AchievementVerificationAuditItemResponse[];
}

const ACHIEVEMENT_INCLUDE = {
  supportingMediaAsset: {
    select: {
      id: true,
      ownerId: true,
      resourceType: true,
      category: true,
      secureUrl: true,
      thumbnailUrl: true,
      mimeType: true,
      format: true,
      sizeBytes: true,
      width: true,
      height: true,
      durationSec: true,
      status: true,
    },
  },
  verificationAudits: {
    orderBy: [{ createdAt: 'desc' }],
    select: {
      id: true,
      action: true,
      previousStatus: true,
      newStatus: true,
      notes: true,
      createdAt: true,
    },
  },
} satisfies Prisma.AchievementInclude;

type AchievementWithRelations = Prisma.AchievementGetPayload<{
  include: typeof ACHIEVEMENT_INCLUDE;
}>;

const MIN_ISSUE_DATE_MS = Date.UTC(1950, 0, 1);

@Injectable()
export class AchievementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mediaService: MediaService,
    private readonly badgesService: BadgesService,
  ) {}

  async getMyAchievements(
    authUser: SessionAuthenticatedUser,
  ): Promise<{ achievements: OwnedAchievementResponse[] }> {
    const records = await this.prisma.achievement.findMany({
      where: { userId: authUser.id },
      orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
      include: ACHIEVEMENT_INCLUDE,
    });

    return {
      achievements: records.map((record) => this.toOwnedResponse(record)),
    };
  }

  async getMyAchievementById(
    authUser: SessionAuthenticatedUser,
    achievementId: string,
  ): Promise<{ achievement: OwnedAchievementResponse }> {
    const record = await this.prisma.achievement.findUnique({
      where: { id: achievementId },
      include: ACHIEVEMENT_INCLUDE,
    });

    if (!record) {
      throw new NotFoundException('Achievement not found.');
    }

    if (record.userId !== authUser.id) {
      throw new ForbiddenException('You do not have permission to access this achievement.');
    }

    return {
      achievement: this.toOwnedResponse(record),
    };
  }

  async createAchievement(
    authUser: SessionAuthenticatedUser,
    dto: CreateAchievementDto,
  ): Promise<{ achievement: OwnedAchievementResponse }> {
    const parsedIssueDate = this.parseAndValidateIssueDate(dto.issueDate);

    if (dto.supportingMediaAssetId) {
      await this.assertValidOwnedReadyMedia(authUser.id, dto.supportingMediaAssetId);
    }

    const created = await this.prisma.achievement.create({
      data: {
        userId: authUser.id,
        title: dto.title,
        description: dto.description ?? null,
        achievementType: dto.achievementType,
        issuingOrganization: dto.issuingOrganization,
        issueDate: parsedIssueDate,
        achievementUrl: dto.achievementUrl ?? null,
        supportingMediaAssetId: dto.supportingMediaAssetId ?? null,
        visibility: dto.visibility ?? ProfileVisibility.PRIVATE,
        verificationStatus: AchievementVerificationStatus.UNVERIFIED,
      },
      include: ACHIEVEMENT_INCLUDE,
    });

    return {
      achievement: this.toOwnedResponse(created),
    };
  }

  async updateAchievement(
    authUser: SessionAuthenticatedUser,
    achievementId: string,
    dto: UpdateAchievementDto,
  ): Promise<{ achievement: OwnedAchievementResponse }> {
    const existing = await this.prisma.achievement.findUnique({
      where: { id: achievementId },
      select: {
        id: true,
        userId: true,
        title: true,
        description: true,
        achievementType: true,
        issuingOrganization: true,
        issueDate: true,
        achievementUrl: true,
        supportingMediaAssetId: true,
        visibility: true,
        verificationStatus: true,
      },
    });

    if (!existing) {
      throw new NotFoundException('Achievement not found.');
    }

    if (existing.userId !== authUser.id) {
      throw new ForbiddenException('You do not have permission to modify this achievement.');
    }

    const parsedIssueDate =
      dto.issueDate !== undefined ? this.parseAndValidateIssueDate(dto.issueDate) : undefined;

    if (dto.supportingMediaAssetId !== undefined && dto.supportingMediaAssetId !== null) {
      await this.assertValidOwnedReadyMedia(authUser.id, dto.supportingMediaAssetId);
    }

    const substantiveClaimChanged =
      (dto.title !== undefined && dto.title !== existing.title) ||
      (dto.description !== undefined && dto.description !== existing.description) ||
      (dto.achievementType !== undefined && dto.achievementType !== existing.achievementType) ||
      (dto.issuingOrganization !== undefined &&
        dto.issuingOrganization !== existing.issuingOrganization) ||
      (parsedIssueDate !== undefined &&
        parsedIssueDate.getTime() !== existing.issueDate.getTime()) ||
      (dto.achievementUrl !== undefined && dto.achievementUrl !== existing.achievementUrl) ||
      (dto.supportingMediaAssetId !== undefined &&
        dto.supportingMediaAssetId !== existing.supportingMediaAssetId);

    const shouldResetVerification =
      substantiveClaimChanged &&
      existing.verificationStatus !== AchievementVerificationStatus.UNVERIFIED;

    const data: Prisma.AchievementUncheckedUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.achievementType !== undefined) data.achievementType = dto.achievementType;
    if (dto.issuingOrganization !== undefined) data.issuingOrganization = dto.issuingOrganization;
    if (parsedIssueDate !== undefined) data.issueDate = parsedIssueDate;
    if (dto.achievementUrl !== undefined) data.achievementUrl = dto.achievementUrl;
    if (dto.supportingMediaAssetId !== undefined) {
      data.supportingMediaAssetId = dto.supportingMediaAssetId;
    }
    if (dto.visibility !== undefined) data.visibility = dto.visibility;

    if (shouldResetVerification) {
      data.verificationStatus = AchievementVerificationStatus.UNVERIFIED;
      data.verificationSubmittedAt = null;
      data.verifiedByUserId = null;
      data.verifiedAt = null;
      data.rejectionReason = null;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.achievement.update({
        where: { id: existing.id },
        data,
        include: ACHIEVEMENT_INCLUDE,
      });

      if (shouldResetVerification) {
        await tx.achievementVerificationAudit.create({
          data: {
            achievementId: existing.id,
            actorUserId: authUser.id,
            action: AchievementVerificationAction.RESET_TO_UNVERIFIED,
            previousStatus: existing.verificationStatus,
            newStatus: AchievementVerificationStatus.UNVERIFIED,
            notes: 'Achievement details were edited by owner; verification status reset.',
          },
        });

        return tx.achievement.findUniqueOrThrow({
          where: { id: existing.id },
          include: ACHIEVEMENT_INCLUDE,
        });
      }

      return saved;
    });

    if (
      existing.supportingMediaAssetId &&
      dto.supportingMediaAssetId !== undefined &&
      dto.supportingMediaAssetId !== existing.supportingMediaAssetId
    ) {
      await this.mediaService.deleteUnreferencedAssetById(existing.supportingMediaAssetId);
    }

    return {
      achievement: this.toOwnedResponse(updated),
    };
  }

  async updateVisibility(
    authUser: SessionAuthenticatedUser,
    achievementId: string,
    dto: UpdateAchievementVisibilityDto,
  ): Promise<{ achievement: OwnedAchievementResponse }> {
    const existing = await this.prisma.achievement.findUnique({
      where: { id: achievementId },
      select: { id: true, userId: true },
    });

    if (!existing) {
      throw new NotFoundException('Achievement not found.');
    }

    if (existing.userId !== authUser.id) {
      throw new ForbiddenException('You do not have permission to modify this achievement.');
    }

    const updated = await this.prisma.achievement.update({
      where: { id: existing.id },
      data: { visibility: dto.visibility },
      include: ACHIEVEMENT_INCLUDE,
    });

    return {
      achievement: this.toOwnedResponse(updated),
    };
  }

  async deleteAchievement(
    authUser: SessionAuthenticatedUser,
    achievementId: string,
  ): Promise<{ deleted: true; id: string; mediaDeleted: boolean }> {
    const existing = await this.prisma.achievement.findUnique({
      where: { id: achievementId },
      select: {
        id: true,
        userId: true,
        supportingMediaAssetId: true,
      },
    });

    if (!existing) {
      throw new NotFoundException('Achievement not found.');
    }

    if (existing.userId !== authUser.id) {
      throw new ForbiddenException('You do not have permission to delete this achievement.');
    }

    await this.prisma.achievement.delete({
      where: { id: existing.id },
    });

    const mediaDeleted = existing.supportingMediaAssetId
      ? await this.mediaService.deleteUnreferencedAssetById(existing.supportingMediaAssetId)
      : false;

    return {
      deleted: true,
      id: existing.id,
      mediaDeleted,
    };
  }

  async submitForVerification(
    authUser: SessionAuthenticatedUser,
    achievementId: string,
  ): Promise<{ achievement: OwnedAchievementResponse }> {
    const existing = await this.prisma.achievement.findUnique({
      where: { id: achievementId },
      select: {
        id: true,
        userId: true,
        verificationStatus: true,
      },
    });

    if (!existing) {
      throw new NotFoundException('Achievement not found.');
    }

    if (existing.userId !== authUser.id) {
      throw new ForbiddenException('You do not have permission to submit this achievement.');
    }

    if (existing.verificationStatus === AchievementVerificationStatus.PENDING_REVIEW) {
      throw new ConflictException('This achievement is already pending verification review.');
    }

    if (existing.verificationStatus === AchievementVerificationStatus.VERIFIED) {
      throw new ConflictException('This achievement has already been verified.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.achievement.update({
        where: { id: existing.id },
        data: {
          verificationStatus: AchievementVerificationStatus.PENDING_REVIEW,
          verificationSubmittedAt: new Date(),
          rejectionReason: null,
        },
      });

      await tx.achievementVerificationAudit.create({
        data: {
          achievementId: existing.id,
          actorUserId: authUser.id,
          action: AchievementVerificationAction.SUBMITTED_FOR_REVIEW,
          previousStatus: existing.verificationStatus,
          newStatus: AchievementVerificationStatus.PENDING_REVIEW,
          notes: 'Submitted by creator for verification review.',
        },
      });

      return tx.achievement.findUniqueOrThrow({
        where: { id: existing.id },
        include: ACHIEVEMENT_INCLUDE,
      });
    });

    return {
      achievement: this.toOwnedResponse(updated),
    };
  }

  async verifyAchievement(
    reviewerUser: SessionAuthenticatedUser,
    achievementId: string,
    dto: VerifyAchievementDto,
  ): Promise<{ achievement: OwnedAchievementResponse }> {
    const existing = await this.prisma.achievement.findUnique({
      where: { id: achievementId },
      select: {
        id: true,
        userId: true,
        verificationStatus: true,
      },
    });

    if (!existing) {
      throw new NotFoundException('Achievement not found.');
    }

    if (existing.userId === reviewerUser.id) {
      throw new ForbiddenException('Reviewers cannot verify or approve their own achievements.');
    }

    if (existing.verificationStatus !== AchievementVerificationStatus.PENDING_REVIEW) {
      throw new ConflictException(
        'Only achievements in PENDING_REVIEW state can receive a verification decision.',
      );
    }

    if (dto.decision === 'REJECTED' && !dto.rejectionReason?.trim()) {
      throw new BadRequestException(
        'A clear rejection reason is required when rejecting an achievement.',
      );
    }

    const nextStatus =
      dto.decision === 'VERIFIED'
        ? AchievementVerificationStatus.VERIFIED
        : AchievementVerificationStatus.REJECTED;
    const action =
      dto.decision === 'VERIFIED'
        ? AchievementVerificationAction.MARKED_VERIFIED
        : AchievementVerificationAction.MARKED_REJECTED;

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.achievement.update({
        where: { id: existing.id },
        data: {
          verificationStatus: nextStatus,
          verifiedByUserId: reviewerUser.id,
          verifiedAt: new Date(),
          rejectionReason: dto.decision === 'REJECTED' ? (dto.rejectionReason ?? null) : null,
        },
      });

      await tx.achievementVerificationAudit.create({
        data: {
          achievementId: existing.id,
          actorUserId: reviewerUser.id,
          action,
          previousStatus: existing.verificationStatus,
          newStatus: nextStatus,
          notes:
            dto.notes ??
            (dto.decision === 'REJECTED' ? (dto.rejectionReason ?? null) : 'Verified by reviewer.'),
        },
      });

      return tx.achievement.findUniqueOrThrow({
        where: { id: existing.id },
        include: ACHIEVEMENT_INCLUDE,
      });
    });

    if (nextStatus === AchievementVerificationStatus.VERIFIED) {
      await this.badgesService.awardVerifiedAchievementBadgeIfEligible(
        existing.userId,
        existing.id,
        reviewerUser.id,
      );
    }

    return {
      achievement: this.toOwnedResponse(updated),
    };
  }

  private parseAndValidateIssueDate(rawDate: string): Date {
    const parsed = new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException('Issue date must be a valid calendar date.');
    }
    const maxAllowedMs = Date.now() + 24 * 60 * 60 * 1000;
    if (parsed.getTime() < MIN_ISSUE_DATE_MS || parsed.getTime() > maxAllowedMs) {
      throw new BadRequestException('Issue date must be between 1950-01-01 and today.');
    }
    return parsed;
  }

  private async assertValidOwnedReadyMedia(ownerId: string, mediaAssetId: string): Promise<void> {
    const asset = await this.prisma.mediaAsset.findUnique({
      where: { id: mediaAssetId },
      select: {
        id: true,
        ownerId: true,
        resourceType: true,
        status: true,
        secureUrl: true,
      },
    });

    if (!asset || asset.status === MediaProcessingStatus.DELETED) {
      throw new BadRequestException(
        'Selected supporting media asset was not found or has been deleted.',
      );
    }

    if (asset.ownerId !== ownerId) {
      throw new ForbiddenException('You can only attach supporting media assets that you own.');
    }

    if (asset.status !== MediaProcessingStatus.READY || !asset.secureUrl) {
      throw new BadRequestException(
        'Only completed, ready media uploads can be attached as supporting evidence.',
      );
    }

    if (
      asset.resourceType !== MediaResourceType.IMAGE &&
      asset.resourceType !== MediaResourceType.VIDEO
    ) {
      throw new BadRequestException('Unsupported media resource type for achievement evidence.');
    }
  }

  private toOwnedResponse(record: AchievementWithRelations): OwnedAchievementResponse {
    const asset = record.supportingMediaAsset;
    const supportingMedia: AchievementSupportingMediaResponse | null =
      asset && asset.status === MediaProcessingStatus.READY && asset.secureUrl
        ? {
            id: asset.id,
            resourceType: asset.resourceType === MediaResourceType.VIDEO ? 'VIDEO' : 'IMAGE',
            category: asset.category,
            mediaUrl: asset.secureUrl,
            thumbnailUrl: asset.thumbnailUrl ?? null,
            mimeType: asset.mimeType,
            format: asset.format ?? null,
            sizeBytes: asset.sizeBytes,
            width: asset.width ?? null,
            height: asset.height ?? null,
            durationSec: asset.durationSec ?? null,
          }
        : null;

    return {
      id: record.id,
      title: record.title,
      description: record.description ?? null,
      achievementType: record.achievementType,
      issuingOrganization: record.issuingOrganization,
      issueDate: record.issueDate.toISOString(),
      achievementUrl: record.achievementUrl ?? null,
      visibility: record.visibility,
      verificationStatus: record.verificationStatus,
      verificationSubmittedAt: record.verificationSubmittedAt
        ? record.verificationSubmittedAt.toISOString()
        : null,
      verifiedAt: record.verifiedAt ? record.verifiedAt.toISOString() : null,
      rejectionReason: record.rejectionReason ?? null,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
      supportingMedia,
      verificationHistory: (record.verificationAudits ?? []).map((audit) => ({
        id: audit.id,
        action: audit.action,
        previousStatus: audit.previousStatus,
        newStatus: audit.newStatus,
        notes: audit.notes ?? null,
        createdAt: audit.createdAt.toISOString(),
      })),
    };
  }
}
