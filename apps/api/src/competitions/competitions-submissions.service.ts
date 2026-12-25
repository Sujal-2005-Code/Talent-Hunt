import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import {
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionAuditAction,
  CompetitionSubmissionStatus,
  CompetitionTeamMemberRole,
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
  MediaCategory,
  type MediaResourceType,
  Prisma,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import { CompetitionEligibilityService } from './competition-eligibility.service';
import type { AttachSubmissionMediaDto } from './dto/attach-submission-media.dto';
import type { CreateSubmissionDraftDto } from './dto/create-submission-draft.dto';
import type { ListAdminSubmissionsQueryDto } from './dto/list-admin-submissions-query.dto';
import type { ReopenSubmissionDto } from './dto/reopen-submission.dto';
import type { UpdateSubmissionDraftDto } from './dto/update-submission-draft.dto';

const SLUG_FORMAT_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ID_FORMAT_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const MAX_SUBMISSION_MEDIA_ATTACHMENTS = 10;
const ALLOWED_SUBMISSION_MEDIA_CATEGORIES = new Set<MediaCategory>([
  MediaCategory.PORTFOLIO_PHOTO,
  MediaCategory.PORTFOLIO_ARTWORK,
  MediaCategory.GENERAL_TALENT,
  MediaCategory.PORTFOLIO_VIDEO,
]);

export interface SubmissionMediaItemResponse {
  id: string;
  mediaAssetId: string;
  sortOrder: number;
  caption: string | null;
  resourceType: MediaResourceType;
  category: MediaCategory;
  secureUrl: string | null;
  thumbnailUrl: string | null;
  mimeType: string;
  width: number | null;
  height: number | null;
  durationSec: number | null;
}

export interface LockCompetitionSubmissionsResponse {
  competitionId: string;
  lockedCount: number;
  skippedAlreadyLockedCount: number;
  unsubmittedDraftCount: number;
  excludedCount: number;
  lockedAt: string;
}

export interface AdminCompetitionSubmissionListItem {
  id: string;
  title: string;
  status: CompetitionSubmissionStatus;
  currentVersion: number;
  submittedAt: string | null;
  reopenUntil: string | null;
  registration: {
    id: string;
    registrationType: CompetitionRegistrationType;
    status: CompetitionRegistrationStatus;
    participant: {
      userId: string;
      username: string | null;
      displayName: string;
    } | null;
    team: {
      id: string;
      name: string;
      status: CompetitionTeamStatus;
    } | null;
  };
}

export interface ListAdminCompetitionSubmissionsResponse {
  competition: {
    id: string;
    status: CompetitionStatus;
    judgingStart: string;
  };
  submissions: AdminCompetitionSubmissionListItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface SubmissionVersionMediaSnapshotItem {
  submissionMediaId: string;
  mediaAssetId: string;
  ownerId: string;
  sortOrder: number;
  caption: string | null;
  resourceType: MediaResourceType;
  category: MediaCategory;
  mimeType: string;
  format: string | null;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  secureUrl: string | null;
  thumbnailUrl: string | null;
}

export interface SubmissionVersionResponse {
  id: string;
  submissionId: string;
  versionNumber: number;
  submittedByUserId: string | null;
  title: string;
  summary: string;
  description: string | null;
  externalLinks: string[];
  mediaSnapshot: SubmissionVersionMediaSnapshotItem[];
  submittedAt: string;
}

export interface SubmissionDraftResponse {
  id: string;
  competitionId: string;
  registrationId: string;
  status: CompetitionSubmissionStatus;
  title: string;
  summary: string;
  description: string | null;
  externalLinks: string[];
  currentVersion: number;
  reopenUntil: string | null;
  submittedAt: string | null;
  lockedAt: string | null;
  createdAt: string;
  updatedAt: string;
  media: SubmissionMediaItemResponse[];
}

interface LockedIndividualRegistrationRow {
  id: string;
  status: CompetitionRegistrationStatus;
}

@Injectable()
export class CompetitionsSubmissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: CompetitionEligibilityService,
    private readonly mediaService: MediaService,
  ) {}

  async createDraft(
    authUser: SessionAuthenticatedUser,
    slug: string,
    dto: CreateSubmissionDraftDto,
    referenceDate: Date = new Date(),
  ): Promise<{ submission: SubmissionDraftResponse }> {
    const externalLinks = dto.externalLinks ?? [];

    try {
      const submission = await this.prisma.$transaction(async (tx) => {
        const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
          tx,
          slug,
        );

        this.eligibilityService.assertWithinSubmissionWindow(competition, referenceDate);
        await this.eligibilityService.assertUserEligibleForCompetition(
          tx,
          authUser.id,
          competition.id,
        );

        const { registrationId, teamId } = await this.lockParticipantRegistrationForUpdate(
          tx,
          competition.id,
          authUser.id,
          'CREATE_DRAFT',
        );

        const existingSubmission = await tx.competitionSubmission.findUnique({
          where: { registrationId },
          select: { id: true },
        });

        if (existingSubmission) {
          throw new ConflictException('A submission draft already exists for this registration.');
        }

        const created = await tx.competitionSubmission.create({
          data: {
            competitionId: competition.id,
            registrationId,
            createdById: authUser.id,
            status: CompetitionSubmissionStatus.DRAFT,
            title: dto.title,
            summary: dto.summary,
            description: dto.description ?? null,
            externalLinks,
            currentVersion: 0,
          },
          select: {
            id: true,
            competitionId: true,
            registrationId: true,
            status: true,
            title: true,
            summary: true,
            description: true,
            externalLinks: true,
            currentVersion: true,
            reopenUntil: true,
            submittedAt: true,
            lockedAt: true,
            createdAt: true,
            updatedAt: true,
          },
        });

        await tx.competitionSubmissionAuditLog.create({
          data: {
            submissionId: created.id,
            actorUserId: authUser.id,
            action: CompetitionSubmissionAuditAction.DRAFT_CREATED,
            previousStatus: null,
            newStatus: CompetitionSubmissionStatus.DRAFT,
            metadata: teamId
              ? { participationType: 'TEAM', teamId }
              : { participationType: 'INDIVIDUAL' },
          },
        });

        return this.toSubmissionResponse(created, []);
      });

      return { submission };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A submission draft already exists for this registration.');
      }
      throw error;
    }
  }

  async createIndividualDraft(
    authUser: SessionAuthenticatedUser,
    slug: string,
    dto: CreateSubmissionDraftDto,
    referenceDate: Date = new Date(),
  ): Promise<{ submission: SubmissionDraftResponse }> {
    return this.createDraft(authUser, slug, dto, referenceDate);
  }

  async updateDraft(
    authUser: SessionAuthenticatedUser,
    slug: string,
    dto: UpdateSubmissionDraftDto,
    referenceDate: Date = new Date(),
  ): Promise<{ submission: SubmissionDraftResponse }> {
    const updateData: Prisma.CompetitionSubmissionUpdateInput = {};
    const updatedFields: string[] = [];

    if (dto.title !== undefined) {
      updateData.title = dto.title;
      updatedFields.push('title');
    }

    if (dto.summary !== undefined) {
      updateData.summary = dto.summary;
      updatedFields.push('summary');
    }

    if (dto.description !== undefined) {
      updateData.description = dto.description;
      updatedFields.push('description');
    }

    if (dto.externalLinks !== undefined) {
      updateData.externalLinks = dto.externalLinks;
      updatedFields.push('externalLinks');
    }

    if (updatedFields.length === 0) {
      throw new BadRequestException('At least one draft field must be provided to update.');
    }

    const submission = await this.prisma.$transaction(async (tx) => {
      const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
        tx,
        slug,
      );

      await this.eligibilityService.assertUserEligibleForCompetition(
        tx,
        authUser.id,
        competition.id,
      );

      const { registrationId, teamId } = await this.lockParticipantRegistrationForUpdate(
        tx,
        competition.id,
        authUser.id,
        'UPDATE_DRAFT',
      );

      const lockedSubmissions = await tx.$queryRaw<
        { id: string; status: CompetitionSubmissionStatus; reopenUntil: Date | null }[]
      >`
        SELECT id, status, reopen_until AS "reopenUntil"
        FROM competition_submissions
        WHERE registration_id = ${registrationId}
          AND competition_id = ${competition.id}
        FOR UPDATE
      `;

      const lockedSubmission = lockedSubmissions[0];
      if (!lockedSubmission) {
        throw new NotFoundException('Submission draft not found.');
      }

      if (lockedSubmission.status !== CompetitionSubmissionStatus.DRAFT) {
        throw new ConflictException('Only DRAFT submissions can be updated.');
      }

      this.eligibilityService.assertWithinEffectiveSubmissionWindow(
        competition,
        lockedSubmission.reopenUntil,
        referenceDate,
      );

      const updated = await tx.competitionSubmission.update({
        where: { id: lockedSubmission.id },
        data: updateData,
        select: {
          id: true,
          competitionId: true,
          registrationId: true,
          status: true,
          title: true,
          summary: true,
          description: true,
          externalLinks: true,
          currentVersion: true,
          reopenUntil: true,
          submittedAt: true,
          lockedAt: true,
          createdAt: true,
          updatedAt: true,
          media: {
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
            select: {
              id: true,
              mediaAssetId: true,
              sortOrder: true,
              caption: true,
              mediaAsset: {
                select: {
                  resourceType: true,
                  category: true,
                  secureUrl: true,
                  thumbnailUrl: true,
                  mimeType: true,
                  width: true,
                  height: true,
                  durationSec: true,
                },
              },
            },
          },
        },
      });

      const reopenMetadata = lockedSubmission.reopenUntil
        ? {
            reopenedEdit: true,
            reopenUntil: lockedSubmission.reopenUntil.toISOString(),
          }
        : {};

      await tx.competitionSubmissionAuditLog.create({
        data: {
          submissionId: updated.id,
          actorUserId: authUser.id,
          action: CompetitionSubmissionAuditAction.DRAFT_UPDATED,
          previousStatus: CompetitionSubmissionStatus.DRAFT,
          newStatus: CompetitionSubmissionStatus.DRAFT,
          metadata: teamId
            ? { updatedFields, participationType: 'TEAM', teamId, ...reopenMetadata }
            : { updatedFields, ...reopenMetadata },
        },
      });

      return this.toSubmissionResponse(updated, this.mapSubmissionMedia(updated.media));
    });

    return { submission };
  }

  async updateIndividualDraft(
    authUser: SessionAuthenticatedUser,
    slug: string,
    dto: UpdateSubmissionDraftDto,
    referenceDate: Date = new Date(),
  ): Promise<{ submission: SubmissionDraftResponse }> {
    return this.updateDraft(authUser, slug, dto, referenceDate);
  }

  private async lockIndividualRegistrationForUpdate(
    tx: Prisma.TransactionClient,
    competitionId: string,
    userId: string,
  ): Promise<LockedIndividualRegistrationRow> {
    const registrations = await tx.$queryRaw<LockedIndividualRegistrationRow[]>`
      SELECT id, status
      FROM competition_registrations
      WHERE competition_id = ${competitionId}
        AND user_id = ${userId}
        AND registration_type = 'INDIVIDUAL'::competition_registration_type
      ORDER BY
        CASE WHEN status = 'REGISTERED'::competition_registration_status THEN 0 ELSE 1 END,
        created_at DESC
      LIMIT 1
      FOR UPDATE
    `;

    const registration = registrations[0];
    if (!registration) {
      throw new NotFoundException('Active individual registration not found.');
    }

    if (registration.status === CompetitionRegistrationStatus.DISQUALIFIED) {
      throw new ForbiddenException(
        'You have been disqualified from this competition and cannot manage a submission.',
      );
    }

    if (registration.status !== CompetitionRegistrationStatus.REGISTERED) {
      throw new ConflictException(
        'Only an active REGISTERED individual participation can manage a submission draft.',
      );
    }

    return registration;
  }

  private mapSubmissionMedia(
    media: Array<{
      id: string;
      mediaAssetId: string;
      sortOrder: number;
      caption: string | null;
      mediaAsset: {
        resourceType: MediaResourceType;
        category: MediaCategory;
        secureUrl: string | null;
        thumbnailUrl: string | null;
        mimeType: string;
        width: number | null;
        height: number | null;
        durationSec: number | null;
      };
    }>,
  ): SubmissionMediaItemResponse[] {
    return media.map((item) => ({
      id: item.id,
      mediaAssetId: item.mediaAssetId,
      sortOrder: item.sortOrder,
      caption: item.caption,
      resourceType: item.mediaAsset.resourceType,
      category: item.mediaAsset.category,
      secureUrl: item.mediaAsset.secureUrl,
      thumbnailUrl: item.mediaAsset.thumbnailUrl,
      mimeType: item.mediaAsset.mimeType,
      width: item.mediaAsset.width,
      height: item.mediaAsset.height,
      durationSec: item.mediaAsset.durationSec,
    }));
  }

  async getSubmission(
    authUser: SessionAuthenticatedUser,
    rawSlug: string,
  ): Promise<{ submission: SubmissionDraftResponse }> {
    const normalizedSlug = rawSlug.trim().toLowerCase();
    if (
      normalizedSlug.length < 3 ||
      normalizedSlug.length > 120 ||
      !SLUG_FORMAT_REGEX.test(normalizedSlug)
    ) {
      throw new NotFoundException('Competition not found.');
    }

    const competition = await this.prisma.competition.findUnique({
      where: { slug: normalizedSlug },
      select: { id: true, status: true },
    });

    if (
      !competition ||
      (competition.status !== CompetitionStatus.PUBLISHED &&
        competition.status !== CompetitionStatus.COMPLETED)
    ) {
      throw new NotFoundException('Competition not found.');
    }

    const acceptedTeamMember = await this.prisma.competitionTeamMember.findFirst({
      where: {
        competitionId: competition.id,
        userId: authUser.id,
        status: CompetitionTeamMemberStatus.ACCEPTED,
      },
      select: {
        teamId: true,
        team: {
          select: {
            status: true,
          },
        },
      },
    });

    let registration: { id: string } | null = null;
    if (acceptedTeamMember) {
      const teamRegs = await this.prisma.competitionRegistration.findMany({
        where: {
          competitionId: competition.id,
          teamId: acceptedTeamMember.teamId,
          registrationType: CompetitionRegistrationType.TEAM,
        },
        orderBy: [{ createdAt: 'desc' }],
        select: { id: true, status: true },
      });

      const teamReg =
        teamRegs.find((entry) => entry.status === CompetitionRegistrationStatus.REGISTERED) ??
        teamRegs[0];

      if (!teamReg) {
        throw new NotFoundException('Active team registration not found.');
      }

      if (teamReg.status === CompetitionRegistrationStatus.DISQUALIFIED) {
        throw new ForbiddenException(
          'Your team has been disqualified from this competition and cannot manage submissions.',
        );
      }

      if (
        acceptedTeamMember.team.status !== CompetitionTeamStatus.REGISTERED ||
        teamReg.status !== CompetitionRegistrationStatus.REGISTERED
      ) {
        throw new ConflictException(
          'Only an active REGISTERED team participation can manage submission drafts.',
        );
      }

      registration = { id: teamReg.id };
    } else {
      registration = await this.prisma.competitionRegistration.findFirst({
        where: {
          competitionId: competition.id,
          userId: authUser.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        select: { id: true },
      });
    }

    if (!registration) {
      throw new NotFoundException('Submission not found.');
    }

    const submission = await this.prisma.competitionSubmission.findUnique({
      where: { registrationId: registration.id },
      select: {
        id: true,
        competitionId: true,
        registrationId: true,
        status: true,
        title: true,
        summary: true,
        description: true,
        externalLinks: true,
        currentVersion: true,
        reopenUntil: true,
        submittedAt: true,
        lockedAt: true,
        createdAt: true,
        updatedAt: true,
        media: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            mediaAssetId: true,
            sortOrder: true,
            caption: true,
            mediaAsset: {
              select: {
                resourceType: true,
                category: true,
                secureUrl: true,
                thumbnailUrl: true,
                mimeType: true,
                width: true,
                height: true,
                durationSec: true,
              },
            },
          },
        },
      },
    });

    if (!submission || submission.competitionId !== competition.id) {
      throw new NotFoundException('Submission not found.');
    }

    return {
      submission: this.toSubmissionResponse(submission, this.mapSubmissionMedia(submission.media)),
    };
  }

  async getIndividualSubmission(
    authUser: SessionAuthenticatedUser,
    rawSlug: string,
  ): Promise<{ submission: SubmissionDraftResponse }> {
    return this.getSubmission(authUser, rawSlug);
  }

  async attachSubmissionMedia(
    authUser: SessionAuthenticatedUser,
    slug: string,
    dto: AttachSubmissionMediaDto,
    referenceDate: Date = new Date(),
  ): Promise<{ submission: SubmissionDraftResponse }> {
    const requestedIds = dto.items.map((item) => item.mediaAssetId);
    if (new Set(requestedIds).size !== requestedIds.length) {
      throw new BadRequestException(
        'Duplicate media asset IDs are not allowed in the same request.',
      );
    }

    try {
      const submission = await this.prisma.$transaction(async (tx) => {
        const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
          tx,
          slug,
        );

        await this.eligibilityService.assertUserEligibleForCompetition(
          tx,
          authUser.id,
          competition.id,
        );

        const lockedSubmission = await this.lockEditableSubmissionForMedia(
          tx,
          competition.id,
          authUser.id,
          'ATTACH',
        );

        this.eligibilityService.assertWithinEffectiveSubmissionWindow(
          competition,
          lockedSubmission.reopenUntil,
          referenceDate,
        );

        const existingMedia = await tx.competitionSubmissionMedia.findMany({
          where: { submissionId: lockedSubmission.id },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: { id: true, mediaAssetId: true, sortOrder: true },
        });

        if (existingMedia.length + dto.items.length > MAX_SUBMISSION_MEDIA_ATTACHMENTS) {
          throw new BadRequestException(
            `A submission may include at most ${MAX_SUBMISSION_MEDIA_ATTACHMENTS} media attachments.`,
          );
        }

        const existingAssetIds = new Set(existingMedia.map((item) => item.mediaAssetId));
        if (dto.items.some((item) => existingAssetIds.has(item.mediaAssetId))) {
          throw new ConflictException(
            'One or more media assets are already attached to this submission.',
          );
        }

        const itemsInLockOrder = [...dto.items].sort((a, b) =>
          a.mediaAssetId < b.mediaAssetId ? -1 : a.mediaAssetId > b.mediaAssetId ? 1 : 0,
        );

        for (const item of itemsInLockOrder) {
          const lockedAsset = await this.mediaService.lockReadyAssetForAttachment(
            tx,
            item.mediaAssetId,
            [authUser.id],
          );

          if (!ALLOWED_SUBMISSION_MEDIA_CATEGORIES.has(lockedAsset.category)) {
            throw new BadRequestException(
              `Media category ${lockedAsset.category} cannot be attached to a competition submission.`,
            );
          }
        }

        const baseSortOrder = existingMedia.length;
        const createdAttachmentIds: string[] = [];

        for (const [i, item] of dto.items.entries()) {
          const createdAttachment = await tx.competitionSubmissionMedia.create({
            data: {
              submissionId: lockedSubmission.id,
              mediaAssetId: item.mediaAssetId,
              sortOrder: baseSortOrder + i,
              caption: item.caption ?? null,
            },
            select: { id: true },
          });
          createdAttachmentIds.push(createdAttachment.id);
        }

        await tx.competitionSubmissionAuditLog.create({
          data: {
            submissionId: lockedSubmission.id,
            actorUserId: authUser.id,
            action: CompetitionSubmissionAuditAction.MEDIA_ATTACHED,
            previousStatus: CompetitionSubmissionStatus.DRAFT,
            newStatus: CompetitionSubmissionStatus.DRAFT,
            metadata: {
              mediaAssetIds: requestedIds,
              attachmentIds: createdAttachmentIds,
              ...(lockedSubmission.reopenUntil
                ? {
                    reopenedEdit: true,
                    reopenUntil: lockedSubmission.reopenUntil.toISOString(),
                  }
                : {}),
            },
          },
        });

        const updated = await this.findSubmissionProjection(tx, lockedSubmission.id);
        return this.toSubmissionResponse(updated, this.mapSubmissionMedia(updated.media));
      });

      return { submission };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(
          'One or more media assets are already attached to this submission.',
        );
      }
      throw error;
    }
  }

  async submitDraft(
    authUser: SessionAuthenticatedUser,
    slug: string,
    referenceDate: Date = new Date(),
  ): Promise<{
    submission: SubmissionDraftResponse;
    version: SubmissionVersionResponse;
  }> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
          tx,
          slug,
        );

        await this.eligibilityService.assertUserEligibleForCompetition(
          tx,
          authUser.id,
          competition.id,
        );

        const { registrationId, teamId } = await this.lockParticipantRegistrationForUpdate(
          tx,
          competition.id,
          authUser.id,
          'SUBMIT',
        );

        const lockedSubmissions = await tx.$queryRaw<
          {
            id: string;
            status: CompetitionSubmissionStatus;
            title: string;
            summary: string;
            description: string | null;
            externalLinks: Prisma.JsonValue;
            currentVersion: number;
            reopenUntil: Date | null;
          }[]
        >`
          SELECT
            id,
            status,
            title,
            summary,
            description,
            external_links AS "externalLinks",
            current_version AS "currentVersion",
            reopen_until AS "reopenUntil"
          FROM competition_submissions
          WHERE registration_id = ${registrationId}
            AND competition_id = ${competition.id}
          FOR UPDATE
        `;

        const lockedSubmission = lockedSubmissions[0];
        if (!lockedSubmission) {
          throw new NotFoundException('Submission draft not found.');
        }

        if (lockedSubmission.status !== CompetitionSubmissionStatus.DRAFT) {
          throw new ConflictException(
            'Only DRAFT submissions can be finalized; this submission has already been finalized or locked.',
          );
        }

        this.eligibilityService.assertWithinEffectiveSubmissionWindow(
          competition,
          lockedSubmission.reopenUntil,
          referenceDate,
        );

        const validatedLinks =
          this.validateStoredSubmissionContentForFinalization(lockedSubmission);

        const attachedMedia = await tx.competitionSubmissionMedia.findMany({
          where: { submissionId: lockedSubmission.id },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            mediaAssetId: true,
            sortOrder: true,
            caption: true,
          },
        });

        if (attachedMedia.length > MAX_SUBMISSION_MEDIA_ATTACHMENTS) {
          throw new BadRequestException(
            `A submission may include at most ${MAX_SUBMISSION_MEDIA_ATTACHMENTS} media attachments.`,
          );
        }

        let allowedOwnerIds: string[];
        if (teamId) {
          const acceptedMembers = await tx.competitionTeamMember.findMany({
            where: {
              teamId,
              competitionId: competition.id,
              status: CompetitionTeamMemberStatus.ACCEPTED,
            },
            select: { userId: true },
          });
          allowedOwnerIds = acceptedMembers.map((member) => member.userId);
        } else {
          allowedOwnerIds = [authUser.id];
        }

        const mediaInLockOrder = [...attachedMedia].sort((a, b) =>
          a.mediaAssetId < b.mediaAssetId ? -1 : a.mediaAssetId > b.mediaAssetId ? 1 : 0,
        );

        const assetDetailsById = new Map<
          string,
          {
            id: string;
            ownerId: string;
            resourceType: MediaResourceType;
            category: MediaCategory;
            mimeType: string;
            format: string | null;
            sizeBytes: number;
            width: number | null;
            height: number | null;
            durationSec: number | null;
            secureUrl: string | null;
            thumbnailUrl: string | null;
          }
        >();

        for (const item of mediaInLockOrder) {
          const lockedAsset = await this.mediaService.lockReadyAssetForAttachment(
            tx,
            item.mediaAssetId,
            allowedOwnerIds,
          );

          if (!ALLOWED_SUBMISSION_MEDIA_CATEGORIES.has(lockedAsset.category)) {
            throw new BadRequestException(
              `Media category ${lockedAsset.category} cannot be finalized in a competition submission.`,
            );
          }

          const assetMetadata = await tx.mediaAsset.findUniqueOrThrow({
            where: { id: lockedAsset.id },
            select: {
              id: true,
              ownerId: true,
              resourceType: true,
              category: true,
              mimeType: true,
              format: true,
              sizeBytes: true,
              width: true,
              height: true,
              durationSec: true,
              secureUrl: true,
              thumbnailUrl: true,
            },
          });

          assetDetailsById.set(lockedAsset.id, assetMetadata);
        }

        const mediaSnapshot: SubmissionVersionMediaSnapshotItem[] = attachedMedia.map((item) => {
          const asset = assetDetailsById.get(item.mediaAssetId);
          if (!asset) {
            throw new BadRequestException('Attached media asset metadata could not be resolved.');
          }
          return {
            submissionMediaId: item.id,
            mediaAssetId: item.mediaAssetId,
            ownerId: asset.ownerId,
            sortOrder: item.sortOrder,
            caption: item.caption,
            resourceType: asset.resourceType,
            category: asset.category,
            mimeType: asset.mimeType,
            format: asset.format,
            sizeBytes: asset.sizeBytes,
            width: asset.width,
            height: asset.height,
            durationSec: asset.durationSec,
            secureUrl: asset.secureUrl,
            thumbnailUrl: asset.thumbnailUrl,
          };
        });

        const nextVersion = lockedSubmission.currentVersion + 1;

        const createdVersion = await tx.competitionSubmissionVersion.create({
          data: {
            submissionId: lockedSubmission.id,
            versionNumber: nextVersion,
            submittedByUserId: authUser.id,
            title: lockedSubmission.title,
            summary: lockedSubmission.summary,
            description: lockedSubmission.description,
            externalLinksJson: validatedLinks,
            mediaSnapshotJson: mediaSnapshot as unknown as Prisma.InputJsonValue,
            submittedAt: referenceDate,
          },
          select: {
            id: true,
            submissionId: true,
            versionNumber: true,
            submittedByUserId: true,
            title: true,
            summary: true,
            description: true,
            externalLinksJson: true,
            mediaSnapshotJson: true,
            submittedAt: true,
          },
        });

        if (attachedMedia.length > 0) {
          await tx.competitionSubmissionVersionMedia.createMany({
            data: attachedMedia.map((item) => ({
              versionId: createdVersion.id,
              mediaAssetId: item.mediaAssetId,
              sortOrder: item.sortOrder,
            })),
          });
        }

        await tx.competitionSubmission.update({
          where: { id: lockedSubmission.id },
          data: {
            status: CompetitionSubmissionStatus.SUBMITTED,
            currentVersion: nextVersion,
            submittedById: authUser.id,
            submittedAt: referenceDate,
            reopenUntil: null,
          },
        });

        const reopenedAuditMetadata = lockedSubmission.reopenUntil
          ? {
              reopenedResubmission: true,
              previousReopenUntil: lockedSubmission.reopenUntil.toISOString(),
              previousVersion: lockedSubmission.currentVersion,
            }
          : {};

        await tx.competitionSubmissionAuditLog.create({
          data: {
            submissionId: lockedSubmission.id,
            actorUserId: authUser.id,
            action: CompetitionSubmissionAuditAction.SUBMITTED,
            previousStatus: CompetitionSubmissionStatus.DRAFT,
            newStatus: CompetitionSubmissionStatus.SUBMITTED,
            metadata: teamId
              ? {
                  versionId: createdVersion.id,
                  versionNumber: nextVersion,
                  mediaCount: attachedMedia.length,
                  participationType: 'TEAM',
                  teamId,
                  ...reopenedAuditMetadata,
                }
              : {
                  versionId: createdVersion.id,
                  versionNumber: nextVersion,
                  mediaCount: attachedMedia.length,
                  participationType: 'INDIVIDUAL',
                  ...reopenedAuditMetadata,
                },
          },
        });

        const updatedSubmission = await this.findSubmissionProjection(tx, lockedSubmission.id);
        return {
          submission: this.toSubmissionResponse(
            updatedSubmission,
            this.mapSubmissionMedia(updatedSubmission.media),
          ),
          version: this.toVersionResponse(createdVersion, mediaSnapshot, validatedLinks),
        };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Submission has already been finalized.');
      }
      throw error;
    }
  }

  private validateStoredSubmissionContentForFinalization(submission: {
    title: string;
    summary: string;
    description: string | null;
    externalLinks: Prisma.JsonValue;
  }): string[] {
    const trimmedTitle = submission.title.trim();
    if (trimmedTitle.length < 1 || trimmedTitle.length > 160) {
      throw new BadRequestException('Submission title must be between 1 and 160 characters.');
    }

    const trimmedSummary = submission.summary.trim();
    if (trimmedSummary.length < 1 || trimmedSummary.length > 500) {
      throw new BadRequestException('Submission summary must be between 1 and 500 characters.');
    }

    if (submission.description !== null && submission.description.length > 8000) {
      throw new BadRequestException('Submission description must not exceed 8000 characters.');
    }

    if (!Array.isArray(submission.externalLinks)) {
      throw new BadRequestException('Submission externalLinks must be an array.');
    }

    if (submission.externalLinks.length > 5) {
      throw new BadRequestException('A submission may include at most 5 external links.');
    }

    const validatedLinks: string[] = [];
    for (const entry of submission.externalLinks) {
      if (typeof entry !== 'string' || entry.length === 0 || entry.length > 500) {
        throw new BadRequestException(
          'Each external link must be a valid URL up to 500 characters.',
        );
      }
      let parsed: URL;
      try {
        parsed = new URL(entry);
      } catch {
        throw new BadRequestException('Each external link must be a valid HTTPS URL.');
      }
      if (parsed.protocol !== 'https:' || !parsed.hostname) {
        throw new BadRequestException('Each external link must use HTTPS.');
      }
      validatedLinks.push(entry);
    }

    return validatedLinks;
  }

  private toVersionResponse(
    version: {
      id: string;
      submissionId: string;
      versionNumber: number;
      submittedByUserId: string | null;
      title: string;
      summary: string;
      description: string | null;
      submittedAt: Date;
    },
    mediaSnapshot: SubmissionVersionMediaSnapshotItem[],
    externalLinks: string[],
  ): SubmissionVersionResponse {
    return {
      id: version.id,
      submissionId: version.submissionId,
      versionNumber: version.versionNumber,
      submittedByUserId: version.submittedByUserId,
      title: version.title,
      summary: version.summary,
      description: version.description,
      externalLinks,
      mediaSnapshot,
      submittedAt: version.submittedAt.toISOString(),
    };
  }

  async listCompetitionSubmissionsByAdmin(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    query: ListAdminSubmissionsQueryDto,
  ): Promise<ListAdminCompetitionSubmissionsResponse> {
    const competitionId = rawCompetitionId.trim();
    if (!ID_FORMAT_REGEX.test(competitionId)) {
      throw new BadRequestException('Invalid competition identifier.');
    }

    const competition = await this.prisma.competition.findUnique({
      where: { id: competitionId },
      select: {
        id: true,
        status: true,
        createdById: true,
        judgingStart: true,
      },
    });

    if (!competition) {
      throw new NotFoundException('Competition not found.');
    }

    const hasManageAll = authUser.permissions.includes('competition:manage_all');
    if (!hasManageAll && competition.createdById !== authUser.id) {
      throw new ForbiddenException(
        'You do not have permission to view submissions for this competition.',
      );
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.CompetitionSubmissionWhereInput = {
      competitionId: competition.id,
      ...(query.status ? { status: query.status } : {}),
    };

    const [total, records] = await Promise.all([
      this.prisma.competitionSubmission.count({ where }),
      this.prisma.competitionSubmission.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          title: true,
          status: true,
          currentVersion: true,
          submittedAt: true,
          reopenUntil: true,
          registration: {
            select: {
              id: true,
              registrationType: true,
              status: true,
              user: {
                select: {
                  id: true,
                  userProfile: {
                    select: {
                      username: true,
                      displayName: true,
                    },
                  },
                },
              },
              team: {
                select: {
                  id: true,
                  name: true,
                  status: true,
                },
              },
            },
          },
        },
      }),
    ]);

    return {
      competition: {
        id: competition.id,
        status: competition.status,
        judgingStart: competition.judgingStart.toISOString(),
      },
      submissions: records.map((record) => ({
        id: record.id,
        title: record.title,
        status: record.status,
        currentVersion: record.currentVersion,
        submittedAt: record.submittedAt ? record.submittedAt.toISOString() : null,
        reopenUntil: record.reopenUntil ? record.reopenUntil.toISOString() : null,
        registration: {
          id: record.registration.id,
          registrationType: record.registration.registrationType,
          status: record.registration.status,
          participant:
            record.registration.registrationType === CompetitionRegistrationType.INDIVIDUAL &&
            record.registration.user
              ? {
                  userId: record.registration.user.id,
                  username: record.registration.user.userProfile?.username ?? null,
                  displayName:
                    record.registration.user.userProfile?.displayName ??
                    record.registration.user.userProfile?.username ??
                    'Participant',
                }
              : null,
          team:
            record.registration.registrationType === CompetitionRegistrationType.TEAM &&
            record.registration.team
              ? {
                  id: record.registration.team.id,
                  name: record.registration.team.name,
                  status: record.registration.team.status,
                }
              : null,
        },
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async reopenSubmissionByAdmin(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    rawSubmissionId: string,
    dto: ReopenSubmissionDto,
    referenceDate: Date = new Date(),
  ): Promise<{ submission: SubmissionDraftResponse }> {
    const competitionId = rawCompetitionId.trim();
    const submissionId = rawSubmissionId.trim();

    if (!ID_FORMAT_REGEX.test(competitionId) || !ID_FORMAT_REGEX.test(submissionId)) {
      throw new BadRequestException('Invalid competition or submission identifier.');
    }

    const reopenUntilDate = new Date(dto.reopenUntil);
    if (Number.isNaN(reopenUntilDate.getTime())) {
      throw new BadRequestException('reopenUntil must be a valid ISO-8601 datetime.');
    }

    if (reopenUntilDate.getTime() <= referenceDate.getTime()) {
      throw new BadRequestException('reopenUntil must be in the future.');
    }

    const submission = await this.prisma.$transaction(async (tx) => {
      const lockedCompetitions = await tx.$queryRaw<
        Array<{
          id: string;
          status: CompetitionStatus;
          createdById: string;
          judgingStart: Date;
        }>
      >`
        SELECT
          id,
          status,
          created_by_id AS "createdById",
          judging_start AS "judgingStart"
        FROM competitions
        WHERE id = ${competitionId}
        FOR UPDATE
      `;

      const competition = lockedCompetitions[0];
      if (!competition) {
        throw new NotFoundException('Competition not found.');
      }

      const hasManageAll = authUser.permissions.includes('competition:manage_all');

      if (!hasManageAll && competition.createdById !== authUser.id) {
        throw new ForbiddenException(
          'You do not have permission to reopen submissions for this competition.',
        );
      }

      if (competition.status !== CompetitionStatus.PUBLISHED) {
        throw new ConflictException(
          `Only PUBLISHED competitions can have submissions reopened (current status: ${competition.status}).`,
        );
      }

      if (referenceDate.getTime() >= competition.judgingStart.getTime()) {
        throw new ConflictException('Submissions cannot be reopened after judging has started.');
      }

      if (reopenUntilDate.getTime() > competition.judgingStart.getTime()) {
        throw new BadRequestException('reopenUntil cannot exceed competition judgingStart.');
      }

      const submissionMeta = await tx.competitionSubmission.findUnique({
        where: { id: submissionId },
        select: { id: true, competitionId: true, registrationId: true },
      });

      if (!submissionMeta || submissionMeta.competitionId !== competition.id) {
        throw new NotFoundException('Submission not found for this competition.');
      }

      const registrationMeta = await tx.competitionRegistration.findUnique({
        where: { id: submissionMeta.registrationId },
        select: {
          id: true,
          competitionId: true,
          registrationType: true,
          teamId: true,
        },
      });

      if (!registrationMeta || registrationMeta.competitionId !== competition.id) {
        throw new NotFoundException('Competition registration not found.');
      }

      if (
        registrationMeta.registrationType === CompetitionRegistrationType.TEAM &&
        registrationMeta.teamId
      ) {
        const lockedTeams = await tx.$queryRaw<
          Array<{ id: string; status: CompetitionTeamStatus }>
        >`
          SELECT id, status
          FROM competition_teams
          WHERE id = ${registrationMeta.teamId}
            AND competition_id = ${competition.id}
          FOR UPDATE
        `;

        const team = lockedTeams[0];
        if (!team) {
          throw new NotFoundException('Competition team not found.');
        }

        if (team.status !== CompetitionTeamStatus.REGISTERED) {
          throw new ConflictException(
            `Only REGISTERED teams can have submissions reopened (current status: ${team.status}).`,
          );
        }
      }

      const lockedRegistrations = await tx.$queryRaw<
        Array<{ id: string; status: CompetitionRegistrationStatus }>
      >`
        SELECT id, status
        FROM competition_registrations
        WHERE id = ${registrationMeta.id}
          AND competition_id = ${competition.id}
        FOR UPDATE
      `;

      const registration = lockedRegistrations[0];
      if (!registration) {
        throw new NotFoundException('Competition registration not found.');
      }

      if (registration.status === CompetitionRegistrationStatus.DISQUALIFIED) {
        throw new ForbiddenException('Disqualified participation cannot be reopened.');
      }

      if (registration.status !== CompetitionRegistrationStatus.REGISTERED) {
        throw new ConflictException(
          `Only REGISTERED participations can be reopened (current status: ${registration.status}).`,
        );
      }

      const lockedSubmissions = await tx.$queryRaw<
        Array<{
          id: string;
          status: CompetitionSubmissionStatus;
          currentVersion: number;
        }>
      >`
        SELECT id, status, current_version AS "currentVersion"
        FROM competition_submissions
        WHERE id = ${submissionMeta.id}
          AND competition_id = ${competition.id}
        FOR UPDATE
      `;

      const lockedSubmission = lockedSubmissions[0];
      if (!lockedSubmission) {
        throw new NotFoundException('Submission not found.');
      }

      if (lockedSubmission.status !== CompetitionSubmissionStatus.SUBMITTED) {
        throw new ConflictException(
          `Only SUBMITTED submissions can be reopened (current status: ${lockedSubmission.status}).`,
        );
      }

      await tx.competitionSubmission.update({
        where: { id: lockedSubmission.id },
        data: {
          status: CompetitionSubmissionStatus.DRAFT,
          reopenUntil: reopenUntilDate,
        },
      });

      await tx.competitionSubmissionAuditLog.create({
        data: {
          submissionId: lockedSubmission.id,
          actorUserId: authUser.id,
          action: CompetitionSubmissionAuditAction.REOPENED,
          previousStatus: CompetitionSubmissionStatus.SUBMITTED,
          newStatus: CompetitionSubmissionStatus.DRAFT,
          reason: dto.reason,
          metadata: {
            previousStatus: CompetitionSubmissionStatus.SUBMITTED,
            currentVersion: lockedSubmission.currentVersion,
            reopenUntil: reopenUntilDate.toISOString(),
            adminUserId: authUser.id,
            reason: dto.reason,
          },
        },
      });

      const updated = await this.findSubmissionProjection(tx, lockedSubmission.id);
      return this.toSubmissionResponse(updated, this.mapSubmissionMedia(updated.media));
    });

    return { submission };
  }

  async lockCompetitionSubmissionsByAdmin(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    referenceDate?: Date,
  ): Promise<LockCompetitionSubmissionsResponse> {
    const competitionId = rawCompetitionId.trim();
    if (!ID_FORMAT_REGEX.test(competitionId)) {
      throw new BadRequestException('Invalid competition identifier.');
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Lock Competition row first (canonical lock order)
      const lockedCompetitions = await tx.$queryRaw<
        Array<{
          id: string;
          status: CompetitionStatus;
          createdById: string;
          judgingStart: Date;
        }>
      >`
        SELECT
          id,
          status,
          created_by_id AS "createdById",
          judging_start AS "judgingStart"
        FROM competitions
        WHERE id = ${competitionId}
        FOR UPDATE
      `;

      const competition = lockedCompetitions[0];
      if (!competition) {
        throw new NotFoundException('Competition not found.');
      }

      const effectiveDate = referenceDate ?? new Date();

      const hasManageAll = authUser.permissions.includes('competition:manage_all');
      if (!hasManageAll && competition.createdById !== authUser.id) {
        throw new ForbiddenException(
          'You do not have permission to lock submissions for this competition.',
        );
      }

      if (competition.status !== CompetitionStatus.PUBLISHED) {
        throw new ConflictException(
          `Only PUBLISHED competitions can have submissions locked (current status: ${competition.status}).`,
        );
      }

      if (effectiveDate.getTime() < competition.judgingStart.getTime()) {
        throw new ConflictException(
          'Submissions cannot be locked before competition judgingStart.',
        );
      }

      // 2. Lock CompetitionTeam rows in deterministic ID order
      const lockedTeams = await tx.$queryRaw<Array<{ id: string; status: CompetitionTeamStatus }>>`
        SELECT id, status
        FROM competition_teams
        WHERE competition_id = ${competition.id}
        ORDER BY id ASC
        FOR UPDATE
      `;
      const teamStatusById = new Map<string, CompetitionTeamStatus>(
        lockedTeams.map((team) => [team.id, team.status]),
      );

      // 3. Lock CompetitionRegistration rows in deterministic ID order
      const lockedRegistrations = await tx.$queryRaw<
        Array<{
          id: string;
          registrationType: CompetitionRegistrationType;
          teamId: string | null;
          status: CompetitionRegistrationStatus;
        }>
      >`
        SELECT
          id,
          registration_type AS "registrationType",
          team_id AS "teamId",
          status
        FROM competition_registrations
        WHERE competition_id = ${competition.id}
        ORDER BY id ASC
        FOR UPDATE
      `;
      const registrationById = new Map(lockedRegistrations.map((reg) => [reg.id, reg]));

      // 4. Lock CompetitionSubmission rows in deterministic ID order
      const lockedSubmissions = await tx.$queryRaw<
        Array<{
          id: string;
          registrationId: string;
          status: CompetitionSubmissionStatus;
          currentVersion: number;
        }>
      >`
        SELECT
          id,
          registration_id AS "registrationId",
          status,
          current_version AS "currentVersion"
        FROM competition_submissions
        WHERE competition_id = ${competition.id}
        ORDER BY id ASC
        FOR UPDATE
      `;

      let lockedCount = 0;
      let skippedAlreadyLockedCount = 0;
      let unsubmittedDraftCount = 0;
      let excludedCount = 0;

      for (const submission of lockedSubmissions) {
        const registration = registrationById.get(submission.registrationId);
        const isRegistrationEligible =
          registration !== undefined &&
          registration.status === CompetitionRegistrationStatus.REGISTERED;
        const isTeamEligible =
          registration?.registrationType !== CompetitionRegistrationType.TEAM ||
          (registration.teamId !== null &&
            teamStatusById.get(registration.teamId) === CompetitionTeamStatus.REGISTERED);

        if (
          !isRegistrationEligible ||
          !isTeamEligible ||
          submission.status === CompetitionSubmissionStatus.DISQUALIFIED
        ) {
          excludedCount += 1;
          continue;
        }

        if (submission.status === CompetitionSubmissionStatus.LOCKED) {
          skippedAlreadyLockedCount += 1;
          continue;
        }

        if (submission.status === CompetitionSubmissionStatus.DRAFT) {
          unsubmittedDraftCount += 1;
          continue;
        }

        if (submission.status !== CompetitionSubmissionStatus.SUBMITTED) {
          throw new InternalServerErrorException(
            `Unexpected submission status ${submission.status} during locking.`,
          );
        }

        if (submission.currentVersion < 1) {
          throw new InternalServerErrorException(
            `Submission integrity error: submission ${submission.id} has invalid currentVersion ${submission.currentVersion}.`,
          );
        }

        const matchingVersion = await tx.competitionSubmissionVersion.findUnique({
          where: {
            submissionId_versionNumber: {
              submissionId: submission.id,
              versionNumber: submission.currentVersion,
            },
          },
          select: { id: true, versionNumber: true },
        });

        if (!matchingVersion) {
          throw new InternalServerErrorException(
            `Submission integrity error: immutable version ${submission.currentVersion} not found for submission ${submission.id}.`,
          );
        }

        await tx.competitionSubmission.update({
          where: { id: submission.id },
          data: {
            status: CompetitionSubmissionStatus.LOCKED,
            lockedAt: effectiveDate,
            lockedById: authUser.id,
            lockedVersionId: matchingVersion.id,
            reopenUntil: null,
          },
        });

        await tx.competitionSubmissionAuditLog.create({
          data: {
            submissionId: submission.id,
            actorUserId: authUser.id,
            action: CompetitionSubmissionAuditAction.LOCKED,
            previousStatus: CompetitionSubmissionStatus.SUBMITTED,
            newStatus: CompetitionSubmissionStatus.LOCKED,
            metadata: {
              previousStatus: CompetitionSubmissionStatus.SUBMITTED,
              lockedVersionId: matchingVersion.id,
              lockedVersionNumber: matchingVersion.versionNumber,
              lockedAt: effectiveDate.toISOString(),
              adminUserId: authUser.id,
            },
          },
        });

        lockedCount += 1;
      }

      return {
        competitionId: competition.id,
        lockedCount,
        skippedAlreadyLockedCount,
        unsubmittedDraftCount,
        excludedCount,
        lockedAt: effectiveDate.toISOString(),
      };
    });
  }

  async detachSubmissionMedia(
    authUser: SessionAuthenticatedUser,
    slug: string,
    rawSubmissionMediaId: string,
    referenceDate: Date = new Date(),
  ): Promise<{ submission: SubmissionDraftResponse }> {
    const submissionMediaId = rawSubmissionMediaId.trim();
    if (!ID_FORMAT_REGEX.test(submissionMediaId)) {
      throw new BadRequestException('Invalid submission media attachment ID.');
    }

    const submission = await this.prisma.$transaction(async (tx) => {
      const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
        tx,
        slug,
      );

      await this.eligibilityService.assertUserEligibleForCompetition(
        tx,
        authUser.id,
        competition.id,
      );

      const lockedSubmission = await this.lockEditableSubmissionForMedia(
        tx,
        competition.id,
        authUser.id,
        'DETACH',
      );

      this.eligibilityService.assertWithinEffectiveSubmissionWindow(
        competition,
        lockedSubmission.reopenUntil,
        referenceDate,
      );

      const target = await tx.competitionSubmissionMedia.findFirst({
        where: {
          id: submissionMediaId,
          submissionId: lockedSubmission.id,
        },
        select: {
          id: true,
          mediaAssetId: true,
        },
      });

      if (!target) {
        throw new NotFoundException('Submission media attachment not found.');
      }

      await tx.competitionSubmissionMedia.delete({
        where: { id: target.id },
      });

      const remaining = await tx.competitionSubmissionMedia.findMany({
        where: { submissionId: lockedSubmission.id },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, sortOrder: true },
      });

      for (const [i, entry] of remaining.entries()) {
        if (entry.sortOrder !== i) {
          await tx.competitionSubmissionMedia.update({
            where: { id: entry.id },
            data: { sortOrder: i },
          });
        }
      }

      await tx.competitionSubmissionAuditLog.create({
        data: {
          submissionId: lockedSubmission.id,
          actorUserId: authUser.id,
          action: CompetitionSubmissionAuditAction.MEDIA_DETACHED,
          previousStatus: CompetitionSubmissionStatus.DRAFT,
          newStatus: CompetitionSubmissionStatus.DRAFT,
          metadata: {
            submissionMediaId: target.id,
            mediaAssetId: target.mediaAssetId,
            ...(lockedSubmission.reopenUntil
              ? {
                  reopenedEdit: true,
                  reopenUntil: lockedSubmission.reopenUntil.toISOString(),
                }
              : {}),
          },
        },
      });

      const updated = await this.findSubmissionProjection(tx, lockedSubmission.id);
      return this.toSubmissionResponse(updated, this.mapSubmissionMedia(updated.media));
    });

    return { submission };
  }

  private async lockEditableSubmissionForMedia(
    tx: Prisma.TransactionClient,
    competitionId: string,
    userId: string,
    mode: 'ATTACH' | 'DETACH',
  ): Promise<{ id: string; status: CompetitionSubmissionStatus; reopenUntil: Date | null }> {
    const { registrationId } = await this.lockParticipantRegistrationForUpdate(
      tx,
      competitionId,
      userId,
      mode === 'ATTACH' ? 'ATTACH_MEDIA' : 'DETACH_MEDIA',
    );

    const lockedSubmissions = await tx.$queryRaw<
      { id: string; status: CompetitionSubmissionStatus; reopenUntil: Date | null }[]
    >`
      SELECT id, status, reopen_until AS "reopenUntil"
      FROM competition_submissions
      WHERE registration_id = ${registrationId}
        AND competition_id = ${competitionId}
      FOR UPDATE
    `;

    const submission = lockedSubmissions[0];
    if (!submission) {
      throw new NotFoundException('Submission draft not found.');
    }

    if (submission.status !== CompetitionSubmissionStatus.DRAFT) {
      throw new ConflictException('Media can only be modified on DRAFT submissions.');
    }

    return submission;
  }

  private async lockParticipantRegistrationForUpdate(
    tx: Prisma.TransactionClient,
    competitionId: string,
    userId: string,
    action: 'CREATE_DRAFT' | 'UPDATE_DRAFT' | 'ATTACH_MEDIA' | 'DETACH_MEDIA' | 'SUBMIT',
  ): Promise<{ registrationId: string; teamId: string | null }> {
    const acceptedMembership = await tx.competitionTeamMember.findFirst({
      where: {
        competitionId,
        userId,
        status: CompetitionTeamMemberStatus.ACCEPTED,
      },
      select: {
        teamId: true,
        role: true,
      },
    });

    if (acceptedMembership) {
      const teams = await tx.$queryRaw<
        { id: string; leaderId: string; status: CompetitionTeamStatus }[]
      >`
        SELECT id, leader_id AS "leaderId", status
        FROM competition_teams
        WHERE id = ${acceptedMembership.teamId}
          AND competition_id = ${competitionId}
        FOR UPDATE
      `;

      const team = teams[0];
      if (!team) {
        throw new NotFoundException('Competition team not found.');
      }

      if (
        (action === 'CREATE_DRAFT' ||
          action === 'UPDATE_DRAFT' ||
          action === 'DETACH_MEDIA' ||
          action === 'SUBMIT') &&
        (team.leaderId !== userId || acceptedMembership.role !== CompetitionTeamMemberRole.LEADER)
      ) {
        const messageByAction = {
          CREATE_DRAFT: 'Only the team leader can create a team submission draft.',
          UPDATE_DRAFT: 'Only the team leader can update team submission content.',
          DETACH_MEDIA: 'Only the team leader can remove submission media.',
          SUBMIT: 'Only the team leader can finalize and submit the team submission.',
        };
        throw new ForbiddenException(messageByAction[action]);
      }

      const teamRegs = await tx.$queryRaw<LockedIndividualRegistrationRow[]>`
        SELECT id, status
        FROM competition_registrations
        WHERE competition_id = ${competitionId}
          AND team_id = ${team.id}
          AND registration_type = 'TEAM'::competition_registration_type
        ORDER BY
          CASE WHEN status = 'REGISTERED'::competition_registration_status THEN 0 ELSE 1 END,
          created_at DESC
        LIMIT 1
        FOR UPDATE
      `;

      const teamReg = teamRegs[0];
      if (!teamReg) {
        throw new NotFoundException('Active team registration not found.');
      }

      if (teamReg.status === CompetitionRegistrationStatus.DISQUALIFIED) {
        throw new ForbiddenException(
          'Your team has been disqualified from this competition and cannot manage submissions.',
        );
      }

      if (
        team.status !== CompetitionTeamStatus.REGISTERED ||
        teamReg.status !== CompetitionRegistrationStatus.REGISTERED
      ) {
        throw new ConflictException(
          'Only an active REGISTERED team participation can manage submission drafts.',
        );
      }

      return { registrationId: teamReg.id, teamId: team.id };
    }

    const indReg = await this.lockIndividualRegistrationForUpdate(tx, competitionId, userId);
    return { registrationId: indReg.id, teamId: null };
  }

  private async findSubmissionProjection(tx: Prisma.TransactionClient, submissionId: string) {
    return tx.competitionSubmission.findUniqueOrThrow({
      where: { id: submissionId },
      select: {
        id: true,
        competitionId: true,
        registrationId: true,
        status: true,
        title: true,
        summary: true,
        description: true,
        externalLinks: true,
        currentVersion: true,
        reopenUntil: true,
        submittedAt: true,
        lockedAt: true,
        createdAt: true,
        updatedAt: true,
        media: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            mediaAssetId: true,
            sortOrder: true,
            caption: true,
            mediaAsset: {
              select: {
                resourceType: true,
                category: true,
                secureUrl: true,
                thumbnailUrl: true,
                mimeType: true,
                width: true,
                height: true,
                durationSec: true,
              },
            },
          },
        },
      },
    });
  }

  private toSubmissionResponse(
    record: {
      id: string;
      competitionId: string;
      registrationId: string;
      status: CompetitionSubmissionStatus;
      title: string;
      summary: string;
      description: string | null;
      externalLinks: Prisma.JsonValue;
      currentVersion: number;
      reopenUntil: Date | null;
      submittedAt: Date | null;
      lockedAt: Date | null;
      createdAt: Date;
      updatedAt: Date;
    },
    media: SubmissionMediaItemResponse[],
  ): SubmissionDraftResponse {
    const externalLinks = Array.isArray(record.externalLinks)
      ? record.externalLinks.filter((entry): entry is string => typeof entry === 'string')
      : [];

    return {
      id: record.id,
      competitionId: record.competitionId,
      registrationId: record.registrationId,
      status: record.status,
      title: record.title,
      summary: record.summary,
      description: record.description,
      externalLinks,
      currentVersion: record.currentVersion,
      reopenUntil: record.reopenUntil ? record.reopenUntil.toISOString() : null,
      submittedAt: record.submittedAt ? record.submittedAt.toISOString() : null,
      lockedAt: record.lockedAt ? record.lockedAt.toISOString() : null,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
      media,
    };
  }
}
