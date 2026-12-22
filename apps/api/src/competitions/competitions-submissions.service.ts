import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionAuditAction,
  CompetitionSubmissionStatus,
  type MediaCategory,
  type MediaResourceType,
  Prisma,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import { CompetitionEligibilityService } from './competition-eligibility.service';
import type { CreateSubmissionDraftDto } from './dto/create-submission-draft.dto';
import type { UpdateSubmissionDraftDto } from './dto/update-submission-draft.dto';

const SLUG_FORMAT_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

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
  ) {}

  async createIndividualDraft(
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

        const registration = await this.lockIndividualRegistrationForUpdate(
          tx,
          competition.id,
          authUser.id,
        );

        const existingSubmission = await tx.competitionSubmission.findUnique({
          where: { registrationId: registration.id },
          select: { id: true },
        });

        if (existingSubmission) {
          throw new ConflictException('A submission draft already exists for this registration.');
        }

        const created = await tx.competitionSubmission.create({
          data: {
            competitionId: competition.id,
            registrationId: registration.id,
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

  async updateIndividualDraft(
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

      this.eligibilityService.assertWithinSubmissionWindow(competition, referenceDate);
      await this.eligibilityService.assertUserEligibleForCompetition(
        tx,
        authUser.id,
        competition.id,
      );

      const registration = await this.lockIndividualRegistrationForUpdate(
        tx,
        competition.id,
        authUser.id,
      );

      const lockedSubmissions = await tx.$queryRaw<
        { id: string; status: CompetitionSubmissionStatus }[]
      >`
        SELECT id, status
        FROM competition_submissions
        WHERE registration_id = ${registration.id}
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

      await tx.competitionSubmissionAuditLog.create({
        data: {
          submissionId: updated.id,
          actorUserId: authUser.id,
          action: CompetitionSubmissionAuditAction.DRAFT_UPDATED,
          previousStatus: CompetitionSubmissionStatus.DRAFT,
          newStatus: CompetitionSubmissionStatus.DRAFT,
          metadata: { updatedFields },
        },
      });

      return this.toSubmissionResponse(updated, this.mapSubmissionMedia(updated.media));
    });

    return { submission };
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

  async getIndividualSubmission(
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

    if (!competition || competition.status !== CompetitionStatus.PUBLISHED) {
      throw new NotFoundException('Competition not found.');
    }

    const registration = await this.prisma.competitionRegistration.findFirst({
      where: {
        competitionId: competition.id,
        userId: authUser.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
      select: { id: true },
    });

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
