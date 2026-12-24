import { Injectable, NotFoundException } from '@nestjs/common';
import {
  CompetitionParticipationMode,
  CompetitionStatus,
  MediaProcessingStatus,
  MediaResourceType,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  buildCompetitionPhaseWhere,
  calculateCompetitionPhase,
  type CompetitionPhase,
} from './competition-phase.utils';
import {
  DEFAULT_PUBLIC_COMPETITIONS_LIMIT,
  type ListPublicCompetitionsQueryDto,
} from './dto/list-public-competitions-query.dto';

const SLUG_FORMAT_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const PUBLIC_COMPETITION_SELECT = {
  id: true,
  slug: true,
  title: true,
  description: true,
  rules: true,
  status: true,
  participationMode: true,
  minTeamSize: true,
  maxTeamSize: true,
  maxParticipants: true,
  registrationStart: true,
  registrationEnd: true,
  competitionStart: true,
  submissionEnd: true,
  competitionEnd: true,
  judgingStart: true,
  judgingEnd: true,
  publishedAt: true,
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
      width: true,
      height: true,
      status: true,
      resourceType: true,
      deletedAt: true,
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
          isActive: true,
        },
      },
    },
  },
} satisfies Prisma.CompetitionSelect;

type PublicCompetitionRecord = Prisma.CompetitionGetPayload<{
  select: typeof PUBLIC_COMPETITION_SELECT;
}>;

export interface PublicCompetitionSummary {
  id: string;
  slug: string;
  title: string;
  description: string;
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
  phase: CompetitionPhase;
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
  }>;
}

export interface PublicCompetitionDetails extends PublicCompetitionSummary {
  rules: string;
}

@Injectable()
export class CompetitionsPublicService {
  constructor(private readonly prisma: PrismaService) {}

  async listPublicCompetitions(
    query: ListPublicCompetitionsQueryDto,
    referenceDate: Date = new Date(),
  ): Promise<{
    competitions: PublicCompetitionSummary[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_PUBLIC_COMPETITIONS_LIMIT;
    const skip = (page - 1) * limit;

    const andConditions: Prisma.CompetitionWhereInput[] = [
      { status: { in: [CompetitionStatus.PUBLISHED, CompetitionStatus.COMPLETED] } },
    ];

    if (query.participationMode) {
      andConditions.push({ participationMode: query.participationMode });
    }

    if (query.category) {
      andConditions.push({
        category: {
          isActive: true,
          OR: [{ id: query.category }, { slug: query.category.toLowerCase() }],
        },
      });
    }

    if (query.skill) {
      andConditions.push({
        eligibleSkills: {
          some: {
            skill: {
              isActive: true,
              OR: [{ id: query.skill }, { slug: query.skill.toLowerCase() }],
            },
          },
        },
      });
    }

    if (query.search) {
      andConditions.push({
        OR: [
          { title: { contains: query.search, mode: 'insensitive' } },
          { description: { contains: query.search, mode: 'insensitive' } },
        ],
      });
    }

    if (query.phase) {
      andConditions.push(buildCompetitionPhaseWhere(query.phase, referenceDate));
    }

    const where: Prisma.CompetitionWhereInput = { AND: andConditions };

    const [total, records] = await this.prisma.$transaction([
      this.prisma.competition.count({ where }),
      this.prisma.competition.findMany({
        where,
        orderBy: [
          { registrationStart: 'asc' },
          { competitionStart: 'asc' },
          { publishedAt: 'desc' },
          { id: 'asc' },
        ],
        skip,
        take: limit,
        select: PUBLIC_COMPETITION_SELECT,
      }),
    ]);

    return {
      competitions: records.map((record) => this.toSummaryResponse(record, referenceDate)),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async getPublicCompetitionBySlug(
    rawSlug: string,
    referenceDate: Date = new Date(),
  ): Promise<{ competition: PublicCompetitionDetails }> {
    const normalizedSlug = rawSlug.trim().toLowerCase();
    if (
      normalizedSlug.length < 3 ||
      normalizedSlug.length > 120 ||
      !SLUG_FORMAT_REGEX.test(normalizedSlug)
    ) {
      throw new NotFoundException('Competition not found.');
    }

    const record = await this.prisma.competition.findFirst({
      where: {
        slug: normalizedSlug,
        status: CompetitionStatus.PUBLISHED,
      },
      select: PUBLIC_COMPETITION_SELECT,
    });

    if (!record) {
      throw new NotFoundException('Competition not found.');
    }

    return {
      competition: this.toDetailsResponse(record, referenceDate),
    };
  }

  private toSummaryResponse(
    record: PublicCompetitionRecord,
    referenceDate: Date,
  ): PublicCompetitionSummary {
    const activeCategory =
      record.category && record.category.isActive
        ? {
            id: record.category.id,
            slug: record.category.slug,
            name: record.category.name,
          }
        : null;

    const publicBanner =
      record.bannerMedia &&
      record.bannerMedia.deletedAt === null &&
      record.bannerMedia.status === MediaProcessingStatus.READY &&
      record.bannerMedia.resourceType === MediaResourceType.IMAGE
        ? {
            id: record.bannerMedia.id,
            secureUrl: record.bannerMedia.secureUrl,
            thumbnailUrl: record.bannerMedia.thumbnailUrl,
            width: record.bannerMedia.width,
            height: record.bannerMedia.height,
          }
        : null;

    const activeSkills = record.eligibleSkills
      .filter((entry) => entry.skill.isActive)
      .map((entry) => ({
        id: entry.skill.id,
        slug: entry.skill.slug,
        name: entry.skill.name,
      }));

    return {
      id: record.id,
      slug: record.slug,
      title: record.title,
      description: record.description,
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
      phase: calculateCompetitionPhase(record, referenceDate),
      category: activeCategory,
      bannerMedia: publicBanner,
      eligibleSkills: activeSkills,
    };
  }

  private toDetailsResponse(
    record: PublicCompetitionRecord,
    referenceDate: Date,
  ): PublicCompetitionDetails {
    return {
      ...this.toSummaryResponse(record, referenceDate),
      rules: record.rules,
    };
  }
}
