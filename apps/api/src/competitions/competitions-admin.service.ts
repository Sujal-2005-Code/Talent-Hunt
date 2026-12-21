import * as crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CompetitionAuditAction,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionStatus,
  MediaProcessingStatus,
  MediaResourceType,
  Prisma,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CancelCompetitionDto } from './dto/cancel-competition.dto';
import type { CreateCompetitionDto } from './dto/create-competition.dto';
import type { ListAdminCompetitionsQueryDto } from './dto/list-admin-competitions-query.dto';
import type { UpdateCompetitionDto } from './dto/update-competition.dto';

type DbClient = Prisma.TransactionClient | PrismaService;

const COMPETITION_ADMIN_INCLUDE = {
  category: {
    select: {
      id: true,
      slug: true,
      name: true,
      isActive: true,
    },
  },
  bannerMedia: {
    select: {
      id: true,
      secureUrl: true,
      thumbnailUrl: true,
      resourceType: true,
      category: true,
      width: true,
      height: true,
      status: true,
    },
  },
  createdBy: {
    select: {
      id: true,
      fullName: true,
    },
  },
  publishedBy: {
    select: {
      id: true,
      fullName: true,
    },
  },
  cancelledBy: {
    select: {
      id: true,
      fullName: true,
    },
  },
  eligibleSkills: {
    orderBy: [{ createdAt: 'asc' }, { skillId: 'asc' }],
    select: {
      skill: {
        select: {
          id: true,
          slug: true,
          name: true,
          categoryId: true,
          isActive: true,
        },
      },
    },
  },
} satisfies Prisma.CompetitionInclude;

const COMPETITION_DETAIL_INCLUDE = {
  ...COMPETITION_ADMIN_INCLUDE,
  auditLogs: {
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 50,
    select: {
      id: true,
      action: true,
      previousStatus: true,
      newStatus: true,
      reason: true,
      metadata: true,
      createdAt: true,
      actorUser: {
        select: {
          id: true,
          fullName: true,
        },
      },
    },
  },
} satisfies Prisma.CompetitionInclude;

type CompetitionListRecord = Prisma.CompetitionGetPayload<{
  include: typeof COMPETITION_ADMIN_INCLUDE;
}>;

type CompetitionDetailRecord = Prisma.CompetitionGetPayload<{
  include: typeof COMPETITION_DETAIL_INCLUDE;
}>;

export interface AdminCompetitionResponse {
  id: string;
  slug: string;
  title: string;
  description: string;
  rules: string;
  status: CompetitionStatus;
  participationMode: CompetitionParticipationMode;
  minTeamSize: number;
  maxTeamSize: number;
  maxParticipants: number | null;
  registrationStart: string;
  registrationEnd: string;
  competitionStart: string;
  submissionEnd: string;
  competitionEnd: string;
  judgingStart: string;
  judgingEnd: string;
  publishedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  category: {
    id: string;
    slug: string;
    name: string;
  } | null;
  bannerMedia: {
    id: string;
    secureUrl: string | null;
    thumbnailUrl: string | null;
    width: number | null;
    height: number | null;
  } | null;
  eligibleSkills: Array<{
    id: string;
    slug: string;
    name: string;
    categoryId: string | null;
  }>;
  createdBy: {
    id: string;
    fullName: string;
  };
  publishedBy: {
    id: string;
    fullName: string;
  } | null;
  cancelledBy: {
    id: string;
    fullName: string;
  } | null;
  auditLogs?: Array<{
    id: string;
    action: CompetitionAuditAction;
    previousStatus: CompetitionStatus | null;
    newStatus: CompetitionStatus | null;
    reason: string | null;
    metadata: Prisma.JsonValue | null;
    createdAt: string;
    actorUser: {
      id: string;
      fullName: string;
    } | null;
  }>;
}

interface TimelineDates {
  registrationStart: Date;
  registrationEnd: Date;
  competitionStart: Date;
  submissionEnd: Date;
  competitionEnd: Date;
  judgingStart: Date;
  judgingEnd: Date;
}

@Injectable()
export class CompetitionsAdminService {
  constructor(private readonly prisma: PrismaService) {}

  async createCompetition(
    authUser: SessionAuthenticatedUser,
    dto: CreateCompetitionDto,
  ): Promise<{ competition: AdminCompetitionResponse }> {
    const participationMode = dto.participationMode ?? CompetitionParticipationMode.INDIVIDUAL;
    const minTeamSize = dto.minTeamSize ?? 1;
    const maxTeamSize = dto.maxTeamSize ?? 1;
    this.validateTeamConfig(participationMode, minTeamSize, maxTeamSize);

    if (
      dto.maxParticipants !== undefined &&
      dto.maxParticipants !== null &&
      dto.maxParticipants < 1
    ) {
      throw new BadRequestException('Maximum participants must be at least 1.');
    }

    const timeline = this.parseAndValidateTimeline(dto, { requireFutureRegistrationEnd: false });
    const uniqueSkillIds = this.dedupeIds(dto.eligibleSkillIds ?? []);
    const hasGlobalManage = this.hasGlobalManagePermission(authUser);

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const slug = dto.slug ? dto.slug : await this.generateUniqueSlug(tx, dto.title);

        await this.validateReferences(tx, {
          categoryId: dto.categoryId,
          eligibleSkillIds: uniqueSkillIds,
          bannerMediaId: dto.bannerMediaId,
          actorUserId: authUser.id,
          competitionOwnerId: authUser.id,
          hasGlobalManage,
        });

        const competition = await tx.competition.create({
          data: {
            slug,
            title: dto.title,
            description: dto.description,
            rules: dto.rules,
            categoryId: dto.categoryId ?? null,
            bannerMediaId: dto.bannerMediaId ?? null,
            participationMode,
            minTeamSize,
            maxTeamSize,
            maxParticipants: dto.maxParticipants ?? null,
            registrationStart: timeline.registrationStart,
            registrationEnd: timeline.registrationEnd,
            competitionStart: timeline.competitionStart,
            submissionEnd: timeline.submissionEnd,
            competitionEnd: timeline.competitionEnd,
            judgingStart: timeline.judgingStart,
            judgingEnd: timeline.judgingEnd,
            status: CompetitionStatus.DRAFT,
            createdById: authUser.id,
            eligibleSkills:
              uniqueSkillIds.length > 0
                ? {
                    create: uniqueSkillIds.map((skillId) => ({ skillId })),
                  }
                : undefined,
          },
          include: COMPETITION_DETAIL_INCLUDE,
        });

        await tx.competitionAuditLog.create({
          data: {
            competitionId: competition.id,
            actorUserId: authUser.id,
            action: CompetitionAuditAction.CREATED,
            previousStatus: null,
            newStatus: CompetitionStatus.DRAFT,
            metadata: {
              slug: competition.slug,
              participationMode: competition.participationMode,
              categoryId: competition.categoryId,
              eligibleSkillCount: uniqueSkillIds.length,
            },
          },
        });

        return tx.competition.findUniqueOrThrow({
          where: { id: competition.id },
          include: COMPETITION_DETAIL_INCLUDE,
        });
      });

      return { competition: this.toAdminResponse(created) };
    } catch (error) {
      this.rethrowKnownPrismaError(error);
      throw error;
    }
  }

  async listAdminCompetitions(
    authUser: SessionAuthenticatedUser,
    query: ListAdminCompetitionsQueryDto,
  ): Promise<{
    competitions: AdminCompetitionResponse[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const hasGlobalManage = this.hasGlobalManagePermission(authUser);

    const where: Prisma.CompetitionWhereInput = {
      ...(hasGlobalManage ? {} : { createdById: authUser.id }),
      ...(query.status ? { status: query.status } : {}),
    };

    if (query.category) {
      where.OR = [{ categoryId: query.category }, { category: { slug: query.category } }];
    }

    if (query.search) {
      const searchFilter: Prisma.CompetitionWhereInput = {
        OR: [
          { title: { contains: query.search, mode: 'insensitive' } },
          { slug: { contains: query.search, mode: 'insensitive' } },
        ],
      };

      if (where.OR) {
        where.AND = [{ OR: where.OR }, searchFilter];
        delete where.OR;
      } else {
        where.OR = searchFilter.OR;
      }
    }

    const [total, items] = await this.prisma.$transaction([
      this.prisma.competition.count({ where }),
      this.prisma.competition.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
        include: COMPETITION_ADMIN_INCLUDE,
      }),
    ]);

    return {
      competitions: items.map((item) => this.toAdminResponse(item)),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async getAdminCompetitionById(
    authUser: SessionAuthenticatedUser,
    competitionId: string,
  ): Promise<{ competition: AdminCompetitionResponse }> {
    const competition = await this.prisma.competition.findUnique({
      where: { id: competitionId },
      include: COMPETITION_DETAIL_INCLUDE,
    });

    if (!competition) {
      throw new NotFoundException('Competition not found.');
    }

    this.assertCanManageCompetition(authUser, competition.createdById);

    return { competition: this.toAdminResponse(competition) };
  }

  async updateDraftCompetition(
    authUser: SessionAuthenticatedUser,
    competitionId: string,
    dto: UpdateCompetitionDto,
  ): Promise<{ competition: AdminCompetitionResponse }> {
    const hasGlobalManage = this.hasGlobalManagePermission(authUser);

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.competition.findUnique({
          where: { id: competitionId },
          include: {
            eligibleSkills: {
              select: { skillId: true },
            },
          },
        });

        if (!existing) {
          throw new NotFoundException('Competition not found.');
        }

        this.assertCanManageCompetition(authUser, existing.createdById);

        if (existing.status !== CompetitionStatus.DRAFT) {
          throw new ConflictException('Only DRAFT competitions can be edited.');
        }

        const nextMode = dto.participationMode ?? existing.participationMode;
        const nextMinTeamSize = dto.minTeamSize ?? existing.minTeamSize;
        const nextMaxTeamSize = dto.maxTeamSize ?? existing.maxTeamSize;
        this.validateTeamConfig(nextMode, nextMinTeamSize, nextMaxTeamSize);

        const nextMaxParticipants =
          dto.maxParticipants !== undefined ? dto.maxParticipants : existing.maxParticipants;
        if (nextMaxParticipants !== null && nextMaxParticipants < 1) {
          throw new BadRequestException('Maximum participants must be at least 1.');
        }

        const nextTimeline = this.parseAndValidateTimeline(
          {
            registrationStart: dto.registrationStart ?? existing.registrationStart,
            registrationEnd: dto.registrationEnd ?? existing.registrationEnd,
            competitionStart: dto.competitionStart ?? existing.competitionStart,
            submissionEnd: dto.submissionEnd ?? existing.submissionEnd,
            competitionEnd: dto.competitionEnd ?? existing.competitionEnd,
            judgingStart: dto.judgingStart ?? existing.judgingStart,
            judgingEnd: dto.judgingEnd ?? existing.judgingEnd,
          },
          { requireFutureRegistrationEnd: false },
        );

        const nextCategoryId = dto.categoryId !== undefined ? dto.categoryId : existing.categoryId;
        const nextBannerMediaId =
          dto.bannerMediaId !== undefined ? dto.bannerMediaId : existing.bannerMediaId;
        const nextSkillIds =
          dto.eligibleSkillIds !== undefined ? this.dedupeIds(dto.eligibleSkillIds) : undefined;

        await this.validateReferences(tx, {
          categoryId: dto.categoryId !== undefined ? nextCategoryId : undefined,
          eligibleSkillIds: nextSkillIds,
          bannerMediaId: dto.bannerMediaId !== undefined ? nextBannerMediaId : undefined,
          actorUserId: authUser.id,
          competitionOwnerId: existing.createdById,
          hasGlobalManage,
        });

        const updateCount = await tx.competition.updateMany({
          where: {
            id: competitionId,
            status: CompetitionStatus.DRAFT,
          },
          data: {
            ...(dto.title !== undefined ? { title: dto.title } : {}),
            ...(dto.slug !== undefined ? { slug: dto.slug } : {}),
            ...(dto.description !== undefined ? { description: dto.description } : {}),
            ...(dto.rules !== undefined ? { rules: dto.rules } : {}),
            ...(dto.categoryId !== undefined ? { categoryId: nextCategoryId } : {}),
            ...(dto.bannerMediaId !== undefined ? { bannerMediaId: nextBannerMediaId } : {}),
            ...(dto.participationMode !== undefined ? { participationMode: nextMode } : {}),
            ...(dto.minTeamSize !== undefined ? { minTeamSize: nextMinTeamSize } : {}),
            ...(dto.maxTeamSize !== undefined ? { maxTeamSize: nextMaxTeamSize } : {}),
            ...(dto.maxParticipants !== undefined ? { maxParticipants: nextMaxParticipants } : {}),
            registrationStart: nextTimeline.registrationStart,
            registrationEnd: nextTimeline.registrationEnd,
            competitionStart: nextTimeline.competitionStart,
            submissionEnd: nextTimeline.submissionEnd,
            competitionEnd: nextTimeline.competitionEnd,
            judgingStart: nextTimeline.judgingStart,
            judgingEnd: nextTimeline.judgingEnd,
          },
        });

        if (updateCount.count !== 1) {
          throw new ConflictException(
            'Competition lifecycle state changed concurrently. Please refresh and try again.',
          );
        }

        if (nextSkillIds !== undefined) {
          await tx.competitionEligibleSkill.deleteMany({
            where: { competitionId },
          });
          if (nextSkillIds.length > 0) {
            await tx.competitionEligibleSkill.createMany({
              data: nextSkillIds.map((skillId) => ({ competitionId, skillId })),
            });
          }
        }

        const updatedFields = Object.entries(dto)
          .filter(([, value]) => value !== undefined)
          .map(([key]) => key);

        await tx.competitionAuditLog.create({
          data: {
            competitionId,
            actorUserId: authUser.id,
            action: CompetitionAuditAction.UPDATED,
            previousStatus: CompetitionStatus.DRAFT,
            newStatus: CompetitionStatus.DRAFT,
            metadata: {
              updatedFields,
            },
          },
        });

        return tx.competition.findUniqueOrThrow({
          where: { id: competitionId },
          include: COMPETITION_DETAIL_INCLUDE,
        });
      });

      return { competition: this.toAdminResponse(updated) };
    } catch (error) {
      this.rethrowKnownPrismaError(error);
      throw error;
    }
  }

  async publishCompetition(
    authUser: SessionAuthenticatedUser,
    competitionId: string,
  ): Promise<{ competition: AdminCompetitionResponse }> {
    const hasGlobalManage = this.hasGlobalManagePermission(authUser);

    const published = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.competition.findUnique({
        where: { id: competitionId },
        include: {
          eligibleSkills: {
            select: {
              skillId: true,
              skill: {
                select: {
                  isActive: true,
                },
              },
            },
          },
        },
      });

      if (!existing) {
        throw new NotFoundException('Competition not found.');
      }

      this.assertCanManageCompetition(authUser, existing.createdById);

      if (existing.status !== CompetitionStatus.DRAFT) {
        throw new ConflictException(
          `Only DRAFT competitions can be published (current status: ${existing.status}).`,
        );
      }

      if (
        existing.title.trim().length < 3 ||
        existing.description.trim().length < 1 ||
        existing.rules.trim().length < 1
      ) {
        throw new BadRequestException(
          'Competition title, description, and rules must be completed before publishing.',
        );
      }

      this.validateTeamConfig(
        existing.participationMode,
        existing.minTeamSize,
        existing.maxTeamSize,
      );

      if (existing.maxParticipants !== null && existing.maxParticipants < 1) {
        throw new BadRequestException('Maximum participants must be at least 1.');
      }

      this.parseAndValidateTimeline(existing, { requireFutureRegistrationEnd: true });

      await this.validateReferences(tx, {
        categoryId: existing.categoryId,
        eligibleSkillIds: existing.eligibleSkills.map((entry) => entry.skillId),
        bannerMediaId: existing.bannerMediaId,
        actorUserId: authUser.id,
        competitionOwnerId: existing.createdById,
        hasGlobalManage,
      });

      const publishedAt = new Date();
      const transition = await tx.competition.updateMany({
        where: {
          id: competitionId,
          status: CompetitionStatus.DRAFT,
        },
        data: {
          status: CompetitionStatus.PUBLISHED,
          publishedAt,
          publishedById: authUser.id,
        },
      });

      if (transition.count !== 1) {
        throw new ConflictException(
          'Competition lifecycle state changed concurrently. Please refresh and try again.',
        );
      }

      await tx.competitionAuditLog.create({
        data: {
          competitionId,
          actorUserId: authUser.id,
          action: CompetitionAuditAction.PUBLISHED,
          previousStatus: CompetitionStatus.DRAFT,
          newStatus: CompetitionStatus.PUBLISHED,
          metadata: {
            publishedAt: publishedAt.toISOString(),
          },
        },
      });

      return tx.competition.findUniqueOrThrow({
        where: { id: competitionId },
        include: COMPETITION_DETAIL_INCLUDE,
      });
    });

    return { competition: this.toAdminResponse(published) };
  }

  async cancelCompetition(
    authUser: SessionAuthenticatedUser,
    competitionId: string,
    dto: CancelCompetitionDto,
  ): Promise<{ competition: AdminCompetitionResponse }> {
    const cancelled = await this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<
        Array<{
          id: string;
          status: CompetitionStatus;
          createdById: string;
        }>
      >`
        SELECT id, status, created_by_id AS "createdById"
        FROM competitions
        WHERE id = ${competitionId}
        FOR UPDATE
      `;

      const existing = lockedRows[0];

      if (!existing) {
        throw new NotFoundException('Competition not found.');
      }

      this.assertCanManageCompetition(authUser, existing.createdById);

      if (existing.status === CompetitionStatus.CANCELLED) {
        throw new ConflictException('Competition is already cancelled.');
      }

      if (existing.status !== CompetitionStatus.PUBLISHED) {
        throw new ConflictException(
          `Only PUBLISHED competitions can be cancelled (current status: ${existing.status}).`,
        );
      }

      const cancelledAt = new Date();
      const transition = await tx.competition.updateMany({
        where: {
          id: competitionId,
          status: CompetitionStatus.PUBLISHED,
        },
        data: {
          status: CompetitionStatus.CANCELLED,
          cancelledAt,
          cancelledById: authUser.id,
          cancellationReason: dto.reason,
        },
      });

      if (transition.count !== 1) {
        throw new ConflictException(
          'Competition lifecycle state changed concurrently. Please refresh and try again.',
        );
      }

      const cancelledRegistrations = await tx.competitionRegistration.updateMany({
        where: {
          competitionId,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        data: {
          status: CompetitionRegistrationStatus.CANCELLED,
        },
      });

      await tx.competitionAuditLog.create({
        data: {
          competitionId,
          actorUserId: authUser.id,
          action: CompetitionAuditAction.CANCELLED,
          previousStatus: CompetitionStatus.PUBLISHED,
          newStatus: CompetitionStatus.CANCELLED,
          reason: dto.reason,
          metadata: {
            cancelledAt: cancelledAt.toISOString(),
            cancelledRegistrationCount: cancelledRegistrations.count,
          },
        },
      });

      return tx.competition.findUniqueOrThrow({
        where: { id: competitionId },
        include: COMPETITION_DETAIL_INCLUDE,
      });
    });

    return { competition: this.toAdminResponse(cancelled) };
  }

  private hasGlobalManagePermission(authUser: SessionAuthenticatedUser): boolean {
    return authUser.permissions.includes('competition:manage_all');
  }

  private assertCanManageCompetition(
    authUser: SessionAuthenticatedUser,
    competitionCreatedById: string,
  ): void {
    if (competitionCreatedById !== authUser.id && !this.hasGlobalManagePermission(authUser)) {
      throw new ForbiddenException('You do not have permission to manage this competition.');
    }
  }

  private dedupeIds(ids: readonly string[]): string[] {
    return Array.from(new Set(ids));
  }

  private validateTeamConfig(
    mode: CompetitionParticipationMode,
    minTeamSize: number,
    maxTeamSize: number,
  ): void {
    if (minTeamSize < 1 || maxTeamSize < minTeamSize) {
      throw new BadRequestException(
        'Team size bounds are invalid: minTeamSize must be >= 1 and <= maxTeamSize.',
      );
    }

    if (
      mode === CompetitionParticipationMode.INDIVIDUAL &&
      (minTeamSize !== 1 || maxTeamSize !== 1)
    ) {
      throw new BadRequestException(
        'INDIVIDUAL competitions must have minTeamSize = 1 and maxTeamSize = 1.',
      );
    }

    if (mode === CompetitionParticipationMode.TEAM && maxTeamSize < 2) {
      throw new BadRequestException('TEAM competitions must allow maxTeamSize >= 2.');
    }
  }

  private parseAndValidateTimeline(
    input: {
      registrationStart: string | Date;
      registrationEnd: string | Date;
      competitionStart: string | Date;
      submissionEnd: string | Date;
      competitionEnd: string | Date;
      judgingStart: string | Date;
      judgingEnd: string | Date;
    },
    options: { requireFutureRegistrationEnd: boolean },
  ): TimelineDates {
    const registrationStart = this.toUtcDate(input.registrationStart, 'registrationStart');
    const registrationEnd = this.toUtcDate(input.registrationEnd, 'registrationEnd');
    const competitionStart = this.toUtcDate(input.competitionStart, 'competitionStart');
    const submissionEnd = this.toUtcDate(input.submissionEnd, 'submissionEnd');
    const competitionEnd = this.toUtcDate(input.competitionEnd, 'competitionEnd');
    const judgingStart = this.toUtcDate(input.judgingStart, 'judgingStart');
    const judgingEnd = this.toUtcDate(input.judgingEnd, 'judgingEnd');

    if (!(registrationStart < registrationEnd)) {
      throw new BadRequestException('registrationStart must be strictly before registrationEnd.');
    }
    if (!(competitionStart >= registrationStart)) {
      throw new BadRequestException('competitionStart must be on or after registrationStart.');
    }
    if (!(submissionEnd > competitionStart)) {
      throw new BadRequestException('submissionEnd must be strictly after competitionStart.');
    }
    if (!(submissionEnd >= registrationEnd)) {
      throw new BadRequestException('submissionEnd must be on or after registrationEnd.');
    }
    if (!(judgingStart >= submissionEnd)) {
      throw new BadRequestException('judgingStart must be on or after submissionEnd.');
    }
    if (!(judgingEnd > judgingStart)) {
      throw new BadRequestException('judgingEnd must be strictly after judgingStart.');
    }
    if (!(competitionEnd >= judgingEnd)) {
      throw new BadRequestException('competitionEnd must be on or after judgingEnd.');
    }

    if (options.requireFutureRegistrationEnd && !(registrationEnd > new Date())) {
      throw new BadRequestException(
        'Cannot publish a competition whose registrationEnd is already in the past.',
      );
    }

    return {
      registrationStart,
      registrationEnd,
      competitionStart,
      submissionEnd,
      competitionEnd,
      judgingStart,
      judgingEnd,
    };
  }

  private toUtcDate(value: string | Date, fieldName: string): Date {
    const parsed = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`${fieldName} must be a valid UTC date.`);
    }
    return parsed;
  }

  private async generateUniqueSlug(tx: DbClient, title: string): Promise<string> {
    const base = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 100);

    const normalizedBase = base.length >= 3 ? base : `competition-${base || 'draft'}`;

    const existing = await tx.competition.findUnique({
      where: { slug: normalizedBase },
      select: { id: true },
    });

    if (!existing) {
      return normalizedBase;
    }

    const suffix = crypto.randomBytes(3).toString('hex');
    return `${normalizedBase.slice(0, 112)}-${suffix}`;
  }

  private async validateReferences(
    tx: DbClient,
    params: {
      categoryId?: string | null;
      eligibleSkillIds?: string[];
      bannerMediaId?: string | null;
      actorUserId: string;
      competitionOwnerId: string;
      hasGlobalManage: boolean;
    },
  ): Promise<void> {
    if (params.categoryId !== undefined && params.categoryId !== null) {
      const category = await tx.talentCategory.findUnique({
        where: { id: params.categoryId },
        select: { id: true, isActive: true },
      });
      if (!category || !category.isActive) {
        throw new BadRequestException('Selected talent category is invalid or inactive.');
      }
    }

    if (params.eligibleSkillIds !== undefined && params.eligibleSkillIds.length > 0) {
      const activeSkills = await tx.skill.findMany({
        where: {
          id: { in: params.eligibleSkillIds },
          isActive: true,
        },
        select: { id: true },
      });

      if (activeSkills.length !== params.eligibleSkillIds.length) {
        throw new BadRequestException('One or more eligible skills are invalid or inactive.');
      }
    }

    if (params.bannerMediaId !== undefined && params.bannerMediaId !== null) {
      const asset = await tx.mediaAsset.findUnique({
        where: { id: params.bannerMediaId },
        select: {
          id: true,
          ownerId: true,
          status: true,
          resourceType: true,
          deletedAt: true,
        },
      });

      if (!asset || asset.deletedAt !== null) {
        throw new BadRequestException('Banner media asset does not exist.');
      }

      const canUseAsset =
        asset.ownerId === params.actorUserId ||
        (params.hasGlobalManage && asset.ownerId === params.competitionOwnerId);

      if (!canUseAsset) {
        throw new ForbiddenException('You do not have permission to attach this media asset.');
      }

      if (asset.status !== MediaProcessingStatus.READY) {
        throw new BadRequestException('Banner media asset must be in READY state.');
      }

      if (asset.resourceType !== MediaResourceType.IMAGE) {
        throw new BadRequestException('Competition banner media must be an IMAGE asset.');
      }
    }
  }

  private rethrowKnownPrismaError(error: unknown): void {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException('A competition with this slug already exists.');
    }
  }

  private toAdminResponse(
    record: CompetitionListRecord | CompetitionDetailRecord,
  ): AdminCompetitionResponse {
    const response: AdminCompetitionResponse = {
      id: record.id,
      slug: record.slug,
      title: record.title,
      description: record.description,
      rules: record.rules,
      status: record.status,
      participationMode: record.participationMode,
      minTeamSize: record.minTeamSize,
      maxTeamSize: record.maxTeamSize,
      maxParticipants: record.maxParticipants,
      registrationStart: record.registrationStart.toISOString(),
      registrationEnd: record.registrationEnd.toISOString(),
      competitionStart: record.competitionStart.toISOString(),
      submissionEnd: record.submissionEnd.toISOString(),
      competitionEnd: record.competitionEnd.toISOString(),
      judgingStart: record.judgingStart.toISOString(),
      judgingEnd: record.judgingEnd.toISOString(),
      publishedAt: record.publishedAt ? record.publishedAt.toISOString() : null,
      cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : null,
      cancellationReason: record.cancellationReason,
      archivedAt: record.archivedAt ? record.archivedAt.toISOString() : null,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
      category: record.category
        ? {
            id: record.category.id,
            slug: record.category.slug,
            name: record.category.name,
          }
        : null,
      bannerMedia: record.bannerMedia
        ? {
            id: record.bannerMedia.id,
            secureUrl: record.bannerMedia.secureUrl,
            thumbnailUrl: record.bannerMedia.thumbnailUrl,
            width: record.bannerMedia.width,
            height: record.bannerMedia.height,
          }
        : null,
      eligibleSkills: record.eligibleSkills.map((entry) => ({
        id: entry.skill.id,
        slug: entry.skill.slug,
        name: entry.skill.name,
        categoryId: entry.skill.categoryId,
      })),
      createdBy: record.createdBy,
      publishedBy: record.publishedBy,
      cancelledBy: record.cancelledBy,
    };

    if ('auditLogs' in record) {
      response.auditLogs = record.auditLogs.map((log) => ({
        id: log.id,
        action: log.action,
        previousStatus: log.previousStatus,
        newStatus: log.newStatus,
        reason: log.reason,
        metadata: log.metadata,
        createdAt: log.createdAt.toISOString(),
        actorUser: log.actorUser,
      }));
    }

    return response;
  }
}
