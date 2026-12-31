import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  MediaProcessingStatus,
  MediaResourceType,
  OpportunityApplicationStatus,
  OpportunityStatus,
  OpportunityType,
  OrganizationMemberRole,
  OrganizationType,
  OrganizationVerificationStatus,
  Prisma,
  ProfileVisibility,
  TalentExperienceLevel,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOpportunityDto } from './dto/create-opportunity.dto';
import { CreateOpportunityApplicationDto } from './dto/create-opportunity-application.dto';
import {
  DEFAULT_MY_APPLICATIONS_LIMIT,
  ListMyApplicationsQueryDto,
} from './dto/list-my-applications-query.dto';
import {
  DEFAULT_PUBLIC_OPPORTUNITIES_LIMIT,
  ListPublicOpportunitiesQueryDto,
} from './dto/list-public-opportunities-query.dto';
import { ListRecruiterOpportunitiesQueryDto } from './dto/list-recruiter-opportunities-query.dto';
import {
  DEFAULT_RECRUITER_APPLICATIONS_LIMIT,
  ListRecruiterOpportunityApplicationsQueryDto,
} from './dto/list-recruiter-opportunity-applications-query.dto';
import { UpdateOpportunityApplicationStatusDto } from './dto/update-opportunity-application-status.dto';
import { UpdateOpportunityDto } from './dto/update-opportunity.dto';

const ID_FORMAT_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export interface RecruiterOpportunityResponse {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  organizationVerificationStatus: OrganizationVerificationStatus;
  createdById: string;
  createdByFullName: string;
  type: OpportunityType;
  title: string;
  description: string;
  requirements: string | null;
  category: {
    id: string;
    slug: string;
    name: string;
  } | null;
  location: string | null;
  isRemote: boolean;
  compensationText: string | null;
  deadlineAt: string | null;
  status: OpportunityStatus;
  publishedAt: string | null;
  closedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface RecruiterOpportunitiesListResponse {
  opportunities: RecruiterOpportunityResponse[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface PublicOpportunityOrganization {
  name: string;
  slug: string;
  organizationType: OrganizationType;
  logoUrl: string | null;
  verificationStatus: OrganizationVerificationStatus;
  isVerified: boolean;
}

export interface PublicOpportunityItem {
  id: string;
  type: OpportunityType;
  title: string;
  description: string;
  requirements: string | null;
  category: {
    slug: string;
    name: string;
  } | null;
  location: string | null;
  isRemote: boolean;
  compensationText: string | null;
  deadlineAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  organization: PublicOpportunityOrganization;
}

export interface PublicOpportunitiesListResponse {
  opportunities: PublicOpportunityItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

const PUBLIC_OPPORTUNITY_SELECT = {
  id: true,
  type: true,
  title: true,
  description: true,
  requirements: true,
  location: true,
  isRemote: true,
  compensationText: true,
  deadlineAt: true,
  publishedAt: true,
  createdAt: true,
  category: {
    select: {
      slug: true,
      name: true,
    },
  },
  organization: {
    select: {
      name: true,
      slug: true,
      organizationType: true,
      verificationStatus: true,
      logoMedia: {
        select: {
          secureUrl: true,
          status: true,
          deletedAt: true,
        },
      },
    },
  },
} satisfies Prisma.OpportunitySelect;

type PublicOpportunityRecord = Prisma.OpportunityGetPayload<{
  select: typeof PUBLIC_OPPORTUNITY_SELECT;
}>;

export interface CreatorApplicationPortfolioItem {
  id: string;
  title: string;
  resourceType: MediaResourceType;
  mediaUrl: string;
  thumbnailUrl: string | null;
}

export interface CreatorOpportunityApplicationItem {
  id: string;
  opportunityId: string;
  status: OpportunityApplicationStatus;
  coverNote: string;
  portfolioItems: CreatorApplicationPortfolioItem[];
  createdAt: string;
  updatedAt: string;
  opportunity: {
    id: string;
    type: OpportunityType;
    title: string;
    status: OpportunityStatus;
    location: string | null;
    isRemote: boolean;
    deadlineAt: string | null;
    organization: PublicOpportunityOrganization;
  };
}

export interface CreatorApplicationsListResponse {
  applications: CreatorOpportunityApplicationItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

const CREATOR_APPLICATION_SELECT = {
  id: true,
  opportunityId: true,
  status: true,
  coverNote: true,
  portfolioItemIdsJson: true,
  createdAt: true,
  updatedAt: true,
  opportunity: {
    select: {
      id: true,
      type: true,
      title: true,
      status: true,
      location: true,
      isRemote: true,
      deadlineAt: true,
      organization: {
        select: {
          name: true,
          slug: true,
          organizationType: true,
          verificationStatus: true,
          logoMedia: {
            select: {
              secureUrl: true,
              status: true,
              deletedAt: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.OpportunityApplicationSelect;

type CreatorApplicationRecord = Prisma.OpportunityApplicationGetPayload<{
  select: typeof CREATOR_APPLICATION_SELECT;
}>;

export interface RecruiterApplicationApplicantSummary {
  id: string;
  displayName: string;
  publicUsername: string | null;
  avatarUrl: string | null;
  primaryCategory: {
    slug: string;
    name: string;
  } | null;
  experienceLevel: TalentExperienceLevel | null;
}

export interface RecruiterApplicationAuditItem {
  id: string;
  actorUserId: string;
  actorName: string;
  previousStatus: OpportunityApplicationStatus;
  newStatus: OpportunityApplicationStatus;
  note: string | null;
  createdAt: string;
}

export interface RecruiterApplicationListItem {
  id: string;
  opportunityId: string;
  status: OpportunityApplicationStatus;
  version: number;
  coverNote: string;
  portfolioItems: CreatorApplicationPortfolioItem[];
  reviewedAt: string | null;
  reviewedByName: string | null;
  createdAt: string;
  updatedAt: string;
  applicant: RecruiterApplicationApplicantSummary;
}

export interface RecruiterApplicationDetailItem extends RecruiterApplicationListItem {
  opportunity: {
    id: string;
    title: string;
    type: OpportunityType;
    status: OpportunityStatus;
    organizationId: string;
    organizationName: string;
    organizationSlug: string;
  };
  auditLogs: RecruiterApplicationAuditItem[];
}

export interface RecruiterOpportunityApplicationsListResponse {
  opportunity: {
    id: string;
    title: string;
    type: OpportunityType;
    status: OpportunityStatus;
    organizationId: string;
    organizationName: string;
    organizationSlug: string;
  };
  applications: RecruiterApplicationListItem[];
  statusCounts: Record<OpportunityApplicationStatus, number>;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

const ALLOWED_APPLICATION_STATUS_TRANSITIONS: Record<
  OpportunityApplicationStatus,
  readonly OpportunityApplicationStatus[]
> = {
  [OpportunityApplicationStatus.SUBMITTED]: [
    OpportunityApplicationStatus.REVIEWING,
    OpportunityApplicationStatus.SHORTLISTED,
    OpportunityApplicationStatus.REJECTED,
  ],
  [OpportunityApplicationStatus.REVIEWING]: [
    OpportunityApplicationStatus.SHORTLISTED,
    OpportunityApplicationStatus.ACCEPTED,
    OpportunityApplicationStatus.REJECTED,
  ],
  [OpportunityApplicationStatus.SHORTLISTED]: [
    OpportunityApplicationStatus.ACCEPTED,
    OpportunityApplicationStatus.REJECTED,
  ],
  [OpportunityApplicationStatus.ACCEPTED]: [],
  [OpportunityApplicationStatus.REJECTED]: [],
};

const RECRUITER_APPLICATION_SELECT = {
  id: true,
  opportunityId: true,
  applicantId: true,
  status: true,
  version: true,
  coverNote: true,
  portfolioItemIdsJson: true,
  reviewedAt: true,
  createdAt: true,
  updatedAt: true,
  reviewedBy: {
    select: {
      fullName: true,
    },
  },
  applicant: {
    select: {
      id: true,
      fullName: true,
      userProfile: {
        select: {
          displayName: true,
          username: true,
          avatarUrl: true,
          visibility: true,
        },
      },
      talentProfile: {
        select: {
          experienceLevel: true,
          primaryCategory: {
            select: {
              slug: true,
              name: true,
            },
          },
        },
      },
    },
  },
  opportunity: {
    select: {
      id: true,
      title: true,
      type: true,
      status: true,
      organizationId: true,
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
        },
      },
    },
  },
  auditLogs: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      actorUserId: true,
      previousStatus: true,
      newStatus: true,
      note: true,
      createdAt: true,
      actor: {
        select: {
          fullName: true,
        },
      },
    },
  },
} satisfies Prisma.OpportunityApplicationSelect;

type RecruiterApplicationRecord = Prisma.OpportunityApplicationGetPayload<{
  select: typeof RECRUITER_APPLICATION_SELECT;
}>;

const OPPORTUNITY_INCLUDE = {
  organization: {
    select: {
      id: true,
      name: true,
      slug: true,
      verificationStatus: true,
    },
  },
  createdBy: {
    select: {
      id: true,
      fullName: true,
    },
  },
  category: {
    select: {
      id: true,
      slug: true,
      name: true,
    },
  },
} satisfies Prisma.OpportunityInclude;

type OpportunityWithRelations = Prisma.OpportunityGetPayload<{
  include: typeof OPPORTUNITY_INCLUDE;
}>;

@Injectable()
export class OpportunitiesService {
  constructor(private readonly prisma: PrismaService) {}

  async createOpportunity(
    authUser: SessionAuthenticatedUser,
    dto: CreateOpportunityDto,
  ): Promise<{ opportunity: RecruiterOpportunityResponse }> {
    const organizationId = this.validateId(dto.organizationId, 'organization');
    const deadlineDate =
      dto.deadlineAt !== undefined ? this.parseFutureDeadline(dto.deadlineAt) : null;

    return this.prisma.$transaction(async (tx) => {
      await this.assertOrganizationWriteAccess(tx, authUser.id, organizationId);

      const categoryId =
        dto.categoryId !== undefined ? await this.validateCategoryId(tx, dto.categoryId) : null;

      const created = await tx.opportunity.create({
        data: {
          organizationId,
          createdById: authUser.id,
          type: dto.type,
          title: dto.title,
          description: dto.description,
          requirements: dto.requirements ?? null,
          categoryId,
          location: dto.location ?? null,
          isRemote: dto.isRemote ?? false,
          compensationText: dto.compensationText ?? null,
          deadlineAt: deadlineDate,
          status: OpportunityStatus.DRAFT,
        },
        include: OPPORTUNITY_INCLUDE,
      });

      return { opportunity: this.toRecruiterOpportunityResponse(created) };
    });
  }

  async listOrganizationOpportunities(
    authUser: SessionAuthenticatedUser,
    query: ListRecruiterOpportunitiesQueryDto,
  ): Promise<RecruiterOpportunitiesListResponse> {
    const organizationId = this.validateId(query.organizationId, 'organization');
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    await this.assertOrganizationReadAccess(this.prisma, authUser.id, organizationId);

    const where: Prisma.OpportunityWhereInput = {
      organizationId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.opportunity.count({ where }),
      this.prisma.opportunity.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: OPPORTUNITY_INCLUDE,
      }),
    ]);

    return {
      opportunities: rows.map((row) => this.toRecruiterOpportunityResponse(row)),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async getRecruiterOpportunityById(
    authUser: SessionAuthenticatedUser,
    rawOpportunityId: string,
  ): Promise<{ opportunity: RecruiterOpportunityResponse }> {
    const opportunityId = this.validateId(rawOpportunityId, 'opportunity');

    const record = await this.prisma.opportunity.findUnique({
      where: { id: opportunityId },
      include: OPPORTUNITY_INCLUDE,
    });

    if (!record) {
      throw new NotFoundException('Opportunity not found.');
    }

    await this.assertOrganizationReadAccess(this.prisma, authUser.id, record.organizationId);

    return { opportunity: this.toRecruiterOpportunityResponse(record) };
  }

  async updateOpportunity(
    authUser: SessionAuthenticatedUser,
    rawOpportunityId: string,
    dto: UpdateOpportunityDto,
  ): Promise<{ opportunity: RecruiterOpportunityResponse }> {
    const opportunityId = this.validateId(rawOpportunityId, 'opportunity');
    const hasEditableField =
      dto.type !== undefined ||
      dto.title !== undefined ||
      dto.description !== undefined ||
      dto.requirements !== undefined ||
      dto.categoryId !== undefined ||
      dto.location !== undefined ||
      dto.isRemote !== undefined ||
      dto.compensationText !== undefined ||
      dto.deadlineAt !== undefined;

    if (!hasEditableField) {
      throw new BadRequestException('At least one opportunity field must be provided to update.');
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await this.lockOpportunityRow(tx, opportunityId);

      await this.assertOrganizationWriteAccess(tx, authUser.id, existing.organizationId);

      if (existing.status === OpportunityStatus.CLOSED) {
        throw new ConflictException('Closed opportunities cannot be edited.');
      }

      if (dto.expectedVersion !== undefined && existing.version !== dto.expectedVersion) {
        throw new ConflictException(
          'Opportunity has been modified by another request. Please refresh and try again.',
        );
      }

      let nextCategoryId: string | null | undefined = undefined;
      if (dto.categoryId !== undefined) {
        nextCategoryId =
          dto.categoryId === null ? null : await this.validateCategoryId(tx, dto.categoryId);
      }

      let nextDeadlineAt: Date | null | undefined = undefined;
      if (dto.deadlineAt !== undefined) {
        nextDeadlineAt = dto.deadlineAt === null ? null : this.parseFutureDeadline(dto.deadlineAt);
      }

      const updated = await tx.opportunity.update({
        where: { id: opportunityId },
        data: {
          ...(dto.type !== undefined ? { type: dto.type } : {}),
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.requirements !== undefined ? { requirements: dto.requirements } : {}),
          ...(nextCategoryId !== undefined ? { categoryId: nextCategoryId } : {}),
          ...(dto.location !== undefined ? { location: dto.location } : {}),
          ...(dto.isRemote !== undefined ? { isRemote: dto.isRemote } : {}),
          ...(dto.compensationText !== undefined ? { compensationText: dto.compensationText } : {}),
          ...(nextDeadlineAt !== undefined ? { deadlineAt: nextDeadlineAt } : {}),
          version: { increment: 1 },
        },
        include: OPPORTUNITY_INCLUDE,
      });

      return { opportunity: this.toRecruiterOpportunityResponse(updated) };
    });
  }

  async publishOpportunity(
    authUser: SessionAuthenticatedUser,
    rawOpportunityId: string,
  ): Promise<{ opportunity: RecruiterOpportunityResponse }> {
    const opportunityId = this.validateId(rawOpportunityId, 'opportunity');

    return this.prisma.$transaction(async (tx) => {
      const existing = await this.lockOpportunityRow(tx, opportunityId);
      const organization = await this.assertOrganizationWriteAccess(
        tx,
        authUser.id,
        existing.organizationId,
      );

      if (organization.verificationStatus !== OrganizationVerificationStatus.VERIFIED) {
        throw new ForbiddenException('Only verified organizations can publish opportunities.');
      }

      if (
        existing.status !== OpportunityStatus.DRAFT &&
        existing.status !== OpportunityStatus.PAUSED
      ) {
        throw new ConflictException(
          `Only DRAFT or PAUSED opportunities can be published (current status: ${existing.status}).`,
        );
      }

      const now = new Date();
      if (existing.deadlineAt && existing.deadlineAt <= now) {
        throw new ConflictException(
          'Cannot publish an opportunity whose application deadline has passed.',
        );
      }

      const updated = await tx.opportunity.update({
        where: { id: opportunityId },
        data: {
          status: OpportunityStatus.OPEN,
          publishedAt: existing.publishedAt ?? now,
          version: { increment: 1 },
        },
        include: OPPORTUNITY_INCLUDE,
      });

      return { opportunity: this.toRecruiterOpportunityResponse(updated) };
    });
  }

  async pauseOpportunity(
    authUser: SessionAuthenticatedUser,
    rawOpportunityId: string,
  ): Promise<{ opportunity: RecruiterOpportunityResponse }> {
    const opportunityId = this.validateId(rawOpportunityId, 'opportunity');

    return this.prisma.$transaction(async (tx) => {
      const existing = await this.lockOpportunityRow(tx, opportunityId);
      await this.assertOrganizationWriteAccess(tx, authUser.id, existing.organizationId);

      if (existing.status !== OpportunityStatus.OPEN) {
        throw new ConflictException(
          `Only OPEN opportunities can be paused (current status: ${existing.status}).`,
        );
      }

      const updated = await tx.opportunity.update({
        where: { id: opportunityId },
        data: {
          status: OpportunityStatus.PAUSED,
          version: { increment: 1 },
        },
        include: OPPORTUNITY_INCLUDE,
      });

      return { opportunity: this.toRecruiterOpportunityResponse(updated) };
    });
  }

  async closeOpportunity(
    authUser: SessionAuthenticatedUser,
    rawOpportunityId: string,
  ): Promise<{ opportunity: RecruiterOpportunityResponse }> {
    const opportunityId = this.validateId(rawOpportunityId, 'opportunity');

    return this.prisma.$transaction(async (tx) => {
      const existing = await this.lockOpportunityRow(tx, opportunityId);
      await this.assertOrganizationWriteAccess(tx, authUser.id, existing.organizationId);

      if (existing.status === OpportunityStatus.CLOSED) {
        throw new ConflictException('Opportunity is already closed.');
      }

      const now = new Date();
      const updated = await tx.opportunity.update({
        where: { id: opportunityId },
        data: {
          status: OpportunityStatus.CLOSED,
          closedAt: now,
          version: { increment: 1 },
        },
        include: OPPORTUNITY_INCLUDE,
      });

      return { opportunity: this.toRecruiterOpportunityResponse(updated) };
    });
  }

  async listPublicOpportunities(
    query: ListPublicOpportunitiesQueryDto,
    now: Date = new Date(),
  ): Promise<PublicOpportunitiesListResponse> {
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_PUBLIC_OPPORTUNITIES_LIMIT;

    const where: Prisma.OpportunityWhereInput = {
      status: OpportunityStatus.OPEN,
      organization: {
        verificationStatus: OrganizationVerificationStatus.VERIFIED,
      },
      ...(query.type ? { type: query.type } : {}),
      ...(query.remote !== undefined ? { isRemote: query.remote } : {}),
      ...(query.category ? { category: { slug: query.category, isActive: true } } : {}),
      AND: [
        {
          OR: [{ deadlineAt: null }, { deadlineAt: { gt: now } }],
        },
        ...(query.q
          ? [
              {
                OR: [
                  { title: { contains: query.q, mode: 'insensitive' as const } },
                  { description: { contains: query.q, mode: 'insensitive' as const } },
                  { location: { contains: query.q, mode: 'insensitive' as const } },
                  { organization: { name: { contains: query.q, mode: 'insensitive' as const } } },
                ],
              },
            ]
          : []),
      ],
    };

    const [total, rows] = await Promise.all([
      this.prisma.opportunity.count({ where }),
      this.prisma.opportunity.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: PUBLIC_OPPORTUNITY_SELECT,
      }),
    ]);

    return {
      opportunities: rows.map((row) => this.toPublicOpportunityItem(row)),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async getPublicOpportunityById(
    rawOpportunityId: string,
    now: Date = new Date(),
  ): Promise<{ opportunity: PublicOpportunityItem }> {
    const opportunityId = this.validateId(rawOpportunityId, 'opportunity');

    const record = await this.prisma.opportunity.findFirst({
      where: {
        id: opportunityId,
        status: OpportunityStatus.OPEN,
        organization: {
          verificationStatus: OrganizationVerificationStatus.VERIFIED,
        },
        OR: [{ deadlineAt: null }, { deadlineAt: { gt: now } }],
      },
      select: PUBLIC_OPPORTUNITY_SELECT,
    });

    if (!record) {
      throw new NotFoundException('Opportunity not found.');
    }

    return { opportunity: this.toPublicOpportunityItem(record) };
  }

  async applyToOpportunity(
    authUser: SessionAuthenticatedUser,
    rawOpportunityId: string,
    dto: CreateOpportunityApplicationDto,
    now: Date = new Date(),
  ): Promise<{ application: CreatorOpportunityApplicationItem }> {
    const opportunityId = this.validateId(rawOpportunityId, 'opportunity');
    const coverNote = dto.coverNote.trim();
    if (!coverNote) {
      throw new BadRequestException('Cover note is required.');
    }

    const uniquePortfolioItemIds = Array.from(new Set(dto.portfolioItemIds ?? []));

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await this.lockOpportunityRow(tx, opportunityId);

        if (existing.status === OpportunityStatus.DRAFT) {
          throw new NotFoundException('Opportunity not found.');
        }

        const organization = await tx.organization.findUnique({
          where: { id: existing.organizationId },
          select: { verificationStatus: true },
        });
        if (
          !organization ||
          organization.verificationStatus !== OrganizationVerificationStatus.VERIFIED
        ) {
          throw new ConflictException(
            'Applications are not available for unverified organizations.',
          );
        }

        if (existing.status !== OpportunityStatus.OPEN) {
          throw new ConflictException(
            `Applications are closed because this opportunity is ${existing.status}.`,
          );
        }

        if (existing.deadlineAt && existing.deadlineAt <= now) {
          throw new ConflictException('The application deadline for this opportunity has passed.');
        }

        const portfolioMap = await this.validateAndResolveApplicantPortfolioItems(
          tx,
          authUser.id,
          uniquePortfolioItemIds,
        );

        const created = await tx.opportunityApplication.create({
          data: {
            opportunityId,
            applicantId: authUser.id,
            coverNote,
            portfolioItemIdsJson: uniquePortfolioItemIds,
            status: OpportunityApplicationStatus.SUBMITTED,
          },
          select: CREATOR_APPLICATION_SELECT,
        });

        return {
          application: this.toCreatorApplicationItem(created, portfolioMap),
        };
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('You have already applied to this opportunity.');
      }
      throw error;
    }
  }

  async getMyOpportunityApplication(
    authUser: SessionAuthenticatedUser,
    rawOpportunityId: string,
  ): Promise<{ application: CreatorOpportunityApplicationItem | null }> {
    const opportunityId = this.validateId(rawOpportunityId, 'opportunity');

    const record = await this.prisma.opportunityApplication.findUnique({
      where: {
        opportunityId_applicantId: {
          opportunityId,
          applicantId: authUser.id,
        },
      },
      select: CREATOR_APPLICATION_SELECT,
    });

    if (!record) {
      return { application: null };
    }

    const portfolioIds = this.extractPortfolioIds(record.portfolioItemIdsJson);
    const portfolioMap = await this.resolveOwnedPortfolioItemsMap(
      this.prisma,
      authUser.id,
      portfolioIds,
    );

    return {
      application: this.toCreatorApplicationItem(record, portfolioMap),
    };
  }

  async listMyApplications(
    authUser: SessionAuthenticatedUser,
    query: ListMyApplicationsQueryDto,
  ): Promise<CreatorApplicationsListResponse> {
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_MY_APPLICATIONS_LIMIT;
    const where: Prisma.OpportunityApplicationWhereInput = {
      applicantId: authUser.id,
    };

    const [total, rows] = await Promise.all([
      this.prisma.opportunityApplication.count({ where }),
      this.prisma.opportunityApplication.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: CREATOR_APPLICATION_SELECT,
      }),
    ]);

    const allPortfolioIds = Array.from(
      new Set(rows.flatMap((row) => this.extractPortfolioIds(row.portfolioItemIdsJson))),
    );
    const portfolioMap = await this.resolveOwnedPortfolioItemsMap(
      this.prisma,
      authUser.id,
      allPortfolioIds,
    );

    return {
      applications: rows.map((row) => this.toCreatorApplicationItem(row, portfolioMap)),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async listRecruiterOpportunityApplications(
    authUser: SessionAuthenticatedUser,
    rawOpportunityId: string,
    query: ListRecruiterOpportunityApplicationsQueryDto,
  ): Promise<RecruiterOpportunityApplicationsListResponse> {
    const opportunityId = this.validateId(rawOpportunityId, 'opportunity');
    const opportunity = await this.prisma.opportunity.findUnique({
      where: { id: opportunityId },
      select: {
        id: true,
        title: true,
        type: true,
        status: true,
        organizationId: true,
        organization: {
          select: {
            name: true,
            slug: true,
          },
        },
      },
    });
    if (!opportunity) {
      throw new NotFoundException('Opportunity not found.');
    }

    await this.assertOrganizationReadAccess(this.prisma, authUser.id, opportunity.organizationId);

    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_RECRUITER_APPLICATIONS_LIMIT;
    const where: Prisma.OpportunityApplicationWhereInput = {
      opportunityId,
      ...(query.status ? { status: query.status } : {}),
    };

    const [groupedCounts, total, rows] = await Promise.all([
      this.prisma.opportunityApplication.groupBy({
        by: ['status'],
        where: { opportunityId },
        _count: { _all: true },
      }),
      this.prisma.opportunityApplication.count({ where }),
      this.prisma.opportunityApplication.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: RECRUITER_APPLICATION_SELECT,
      }),
    ]);

    const statusCounts: Record<OpportunityApplicationStatus, number> = {
      [OpportunityApplicationStatus.SUBMITTED]: 0,
      [OpportunityApplicationStatus.REVIEWING]: 0,
      [OpportunityApplicationStatus.SHORTLISTED]: 0,
      [OpportunityApplicationStatus.ACCEPTED]: 0,
      [OpportunityApplicationStatus.REJECTED]: 0,
    };
    for (const group of groupedCounts) {
      statusCounts[group.status] = group._count._all;
    }

    const portfolioMaps = await Promise.all(
      rows.map(async (row) => {
        const ids = this.extractPortfolioIds(row.portfolioItemIdsJson);
        const map = await this.resolveOwnedPortfolioItemsMap(this.prisma, row.applicantId, ids);
        return [row.id, map] as const;
      }),
    );
    const portfolioByAppId = new Map(portfolioMaps);

    return {
      opportunity: {
        id: opportunity.id,
        title: opportunity.title,
        type: opportunity.type,
        status: opportunity.status,
        organizationId: opportunity.organizationId,
        organizationName: opportunity.organization.name,
        organizationSlug: opportunity.organization.slug,
      },
      applications: rows.map((row) =>
        this.toRecruiterApplicationListItem(row, portfolioByAppId.get(row.id) ?? new Map()),
      ),
      statusCounts,
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async getRecruiterApplicationById(
    authUser: SessionAuthenticatedUser,
    rawApplicationId: string,
  ): Promise<{ application: RecruiterApplicationDetailItem }> {
    const applicationId = this.validateId(rawApplicationId, 'application');
    const record = await this.prisma.opportunityApplication.findUnique({
      where: { id: applicationId },
      select: RECRUITER_APPLICATION_SELECT,
    });
    if (!record) {
      throw new NotFoundException('Application not found.');
    }

    await this.assertOrganizationReadAccess(
      this.prisma,
      authUser.id,
      record.opportunity.organizationId,
    );

    const portfolioIds = this.extractPortfolioIds(record.portfolioItemIdsJson);
    const portfolioMap = await this.resolveOwnedPortfolioItemsMap(
      this.prisma,
      record.applicantId,
      portfolioIds,
    );

    return {
      application: this.toRecruiterApplicationDetailItem(record, portfolioMap),
    };
  }

  async updateRecruiterApplicationStatus(
    authUser: SessionAuthenticatedUser,
    rawApplicationId: string,
    dto: UpdateOpportunityApplicationStatusDto,
  ): Promise<{ application: RecruiterApplicationDetailItem }> {
    const applicationId = this.validateId(rawApplicationId, 'application');

    return this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<
        Array<{
          id: string;
          opportunityId: string;
          applicantId: string;
          status: OpportunityApplicationStatus;
          version: number;
        }>
      >`
        SELECT
          id,
          opportunity_id AS "opportunityId",
          applicant_id AS "applicantId",
          status,
          version
        FROM opportunity_applications
        WHERE id = ${applicationId}
        FOR UPDATE
      `;

      const existing = lockedRows[0];
      if (!existing) {
        throw new NotFoundException('Application not found.');
      }

      const opportunity = await tx.opportunity.findUnique({
        where: { id: existing.opportunityId },
        select: { id: true, organizationId: true },
      });
      if (!opportunity) {
        throw new NotFoundException('Opportunity not found.');
      }

      await this.assertOrganizationWriteAccess(tx, authUser.id, opportunity.organizationId);

      if (dto.expectedVersion !== existing.version) {
        throw new ConflictException(
          'Application has been modified by another reviewer. Refresh and try again.',
        );
      }

      if (dto.status === existing.status) {
        throw new ConflictException(`Application is already in ${existing.status} status.`);
      }

      const allowedNext = ALLOWED_APPLICATION_STATUS_TRANSITIONS[existing.status] ?? [];
      if (!allowedNext.includes(dto.status)) {
        throw new ConflictException(
          `Cannot transition application from ${existing.status} to ${dto.status}.`,
        );
      }

      const now = new Date();
      const updated = await tx.opportunityApplication.update({
        where: { id: applicationId },
        data: {
          status: dto.status,
          reviewedById: authUser.id,
          reviewedAt: now,
          version: { increment: 1 },
        },
        select: RECRUITER_APPLICATION_SELECT,
      });

      await tx.opportunityApplicationAuditLog.create({
        data: {
          applicationId,
          actorUserId: authUser.id,
          previousStatus: existing.status,
          newStatus: dto.status,
          note: dto.note ?? null,
          createdAt: now,
        },
      });

      const refreshed = await tx.opportunityApplication.findUnique({
        where: { id: updated.id },
        select: RECRUITER_APPLICATION_SELECT,
      });
      if (!refreshed) {
        throw new NotFoundException('Application not found.');
      }

      const portfolioIds = this.extractPortfolioIds(refreshed.portfolioItemIdsJson);
      const portfolioMap = await this.resolveOwnedPortfolioItemsMap(
        tx,
        refreshed.applicantId,
        portfolioIds,
      );

      return {
        application: this.toRecruiterApplicationDetailItem(refreshed, portfolioMap),
      };
    });
  }

  private toRecruiterApplicationListItem(
    record: RecruiterApplicationRecord,
    portfolioMap: Map<string, CreatorApplicationPortfolioItem>,
  ): RecruiterApplicationListItem {
    const portfolioIds = this.extractPortfolioIds(record.portfolioItemIdsJson);
    const portfolioItems = portfolioIds
      .map((id) => portfolioMap.get(id))
      .filter((item): item is CreatorApplicationPortfolioItem => Boolean(item));

    const userProfile = record.applicant.userProfile;
    const talentProfile = record.applicant.talentProfile;

    return {
      id: record.id,
      opportunityId: record.opportunityId,
      status: record.status,
      version: record.version,
      coverNote: record.coverNote,
      portfolioItems,
      reviewedAt: record.reviewedAt ? record.reviewedAt.toISOString() : null,
      reviewedByName: record.reviewedBy?.fullName ?? null,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
      applicant: {
        id: record.applicant.id,
        displayName: userProfile?.displayName || record.applicant.fullName,
        publicUsername:
          userProfile?.visibility === ProfileVisibility.PUBLIC && userProfile.username
            ? userProfile.username
            : null,
        avatarUrl: userProfile?.avatarUrl ?? null,
        primaryCategory: talentProfile?.primaryCategory
          ? {
              slug: talentProfile.primaryCategory.slug,
              name: talentProfile.primaryCategory.name,
            }
          : null,
        experienceLevel: talentProfile?.experienceLevel ?? null,
      },
    };
  }

  private toRecruiterApplicationDetailItem(
    record: RecruiterApplicationRecord,
    portfolioMap: Map<string, CreatorApplicationPortfolioItem>,
  ): RecruiterApplicationDetailItem {
    return {
      ...this.toRecruiterApplicationListItem(record, portfolioMap),
      opportunity: {
        id: record.opportunity.id,
        title: record.opportunity.title,
        type: record.opportunity.type,
        status: record.opportunity.status,
        organizationId: record.opportunity.organizationId,
        organizationName: record.opportunity.organization.name,
        organizationSlug: record.opportunity.organization.slug,
      },
      auditLogs: record.auditLogs.map((entry) => ({
        id: entry.id,
        actorUserId: entry.actorUserId,
        actorName: entry.actor.fullName,
        previousStatus: entry.previousStatus,
        newStatus: entry.newStatus,
        note: entry.note,
        createdAt: entry.createdAt.toISOString(),
      })),
    };
  }

  private async validateAndResolveApplicantPortfolioItems(
    tx: Prisma.TransactionClient,
    applicantId: string,
    portfolioItemIds: string[],
  ): Promise<Map<string, CreatorApplicationPortfolioItem>> {
    if (portfolioItemIds.length === 0) {
      return new Map();
    }

    const rows = await tx.portfolioItem.findMany({
      where: { id: { in: portfolioItemIds } },
      select: {
        id: true,
        userId: true,
        title: true,
        mediaAsset: {
          select: {
            resourceType: true,
            secureUrl: true,
            thumbnailUrl: true,
            deletedAt: true,
            status: true,
          },
        },
      },
    });

    const byId = new Map(rows.map((row) => [row.id, row]));
    const resolved = new Map<string, CreatorApplicationPortfolioItem>();

    for (const itemId of portfolioItemIds) {
      const item = byId.get(itemId);
      if (!item) {
        throw new BadRequestException('Selected portfolio item does not exist.');
      }
      if (item.userId !== applicantId) {
        throw new ForbiddenException('You can only attach your own portfolio items.');
      }
      if (
        item.mediaAsset.deletedAt !== null ||
        item.mediaAsset.status !== MediaProcessingStatus.READY ||
        !item.mediaAsset.secureUrl
      ) {
        throw new BadRequestException('Selected portfolio item media is inactive or unavailable.');
      }

      resolved.set(item.id, {
        id: item.id,
        title: item.title,
        resourceType: item.mediaAsset.resourceType,
        mediaUrl: item.mediaAsset.secureUrl,
        thumbnailUrl: item.mediaAsset.thumbnailUrl ?? null,
      });
    }

    return resolved;
  }

  private async resolveOwnedPortfolioItemsMap(
    db: Prisma.TransactionClient | PrismaService,
    applicantId: string,
    portfolioItemIds: string[],
  ): Promise<Map<string, CreatorApplicationPortfolioItem>> {
    if (portfolioItemIds.length === 0) {
      return new Map();
    }

    const rows = await db.portfolioItem.findMany({
      where: {
        id: { in: portfolioItemIds },
        userId: applicantId,
      },
      select: {
        id: true,
        title: true,
        mediaAsset: {
          select: {
            resourceType: true,
            secureUrl: true,
            thumbnailUrl: true,
            deletedAt: true,
            status: true,
          },
        },
      },
    });

    const map = new Map<string, CreatorApplicationPortfolioItem>();
    for (const item of rows) {
      if (
        item.mediaAsset.deletedAt !== null ||
        item.mediaAsset.status !== MediaProcessingStatus.READY ||
        !item.mediaAsset.secureUrl
      ) {
        continue;
      }
      map.set(item.id, {
        id: item.id,
        title: item.title,
        resourceType: item.mediaAsset.resourceType,
        mediaUrl: item.mediaAsset.secureUrl,
        thumbnailUrl: item.mediaAsset.thumbnailUrl ?? null,
      });
    }
    return map;
  }

  private extractPortfolioIds(raw: Prisma.JsonValue): string[] {
    if (!Array.isArray(raw)) {
      return [];
    }
    return raw.filter((item): item is string => typeof item === 'string');
  }

  private toCreatorApplicationItem(
    record: CreatorApplicationRecord,
    portfolioMap: Map<string, CreatorApplicationPortfolioItem>,
  ): CreatorOpportunityApplicationItem {
    const portfolioIds = this.extractPortfolioIds(record.portfolioItemIdsJson);
    const portfolioItems = portfolioIds
      .map((id) => portfolioMap.get(id))
      .filter((item): item is CreatorApplicationPortfolioItem => Boolean(item));

    const logoUrl =
      record.opportunity.organization.logoMedia &&
      record.opportunity.organization.logoMedia.deletedAt === null &&
      record.opportunity.organization.logoMedia.status === MediaProcessingStatus.READY
        ? (record.opportunity.organization.logoMedia.secureUrl ?? null)
        : null;

    return {
      id: record.id,
      opportunityId: record.opportunityId,
      status: record.status,
      coverNote: record.coverNote,
      portfolioItems,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
      opportunity: {
        id: record.opportunity.id,
        type: record.opportunity.type,
        title: record.opportunity.title,
        status: record.opportunity.status,
        location: record.opportunity.location,
        isRemote: record.opportunity.isRemote,
        deadlineAt: record.opportunity.deadlineAt
          ? record.opportunity.deadlineAt.toISOString()
          : null,
        organization: {
          name: record.opportunity.organization.name,
          slug: record.opportunity.organization.slug,
          organizationType: record.opportunity.organization.organizationType,
          logoUrl,
          verificationStatus: record.opportunity.organization.verificationStatus,
          isVerified:
            record.opportunity.organization.verificationStatus ===
            OrganizationVerificationStatus.VERIFIED,
        },
      },
    };
  }

  private toPublicOpportunityItem(record: PublicOpportunityRecord): PublicOpportunityItem {
    const logoUrl =
      record.organization.logoMedia &&
      record.organization.logoMedia.deletedAt === null &&
      record.organization.logoMedia.status === MediaProcessingStatus.READY
        ? (record.organization.logoMedia.secureUrl ?? null)
        : null;

    return {
      id: record.id,
      type: record.type,
      title: record.title,
      description: record.description,
      requirements: record.requirements,
      category: record.category
        ? {
            slug: record.category.slug,
            name: record.category.name,
          }
        : null,
      location: record.location,
      isRemote: record.isRemote,
      compensationText: record.compensationText,
      deadlineAt: record.deadlineAt ? record.deadlineAt.toISOString() : null,
      publishedAt: record.publishedAt ? record.publishedAt.toISOString() : null,
      createdAt: record.createdAt.toISOString(),
      organization: {
        name: record.organization.name,
        slug: record.organization.slug,
        organizationType: record.organization.organizationType,
        logoUrl,
        verificationStatus: record.organization.verificationStatus,
        isVerified:
          record.organization.verificationStatus === OrganizationVerificationStatus.VERIFIED,
      },
    };
  }

  private async lockOpportunityRow(tx: Prisma.TransactionClient, opportunityId: string) {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        organizationId: string;
        status: OpportunityStatus;
        version: number;
        deadlineAt: Date | null;
        publishedAt: Date | null;
      }>
    >`
      SELECT
        id,
        organization_id AS "organizationId",
        status,
        version,
        deadline_at AS "deadlineAt",
        published_at AS "publishedAt"
      FROM opportunities
      WHERE id = ${opportunityId}
      FOR UPDATE
    `;

    const existing = rows[0];
    if (!existing) {
      throw new NotFoundException('Opportunity not found.');
    }
    return existing;
  }

  private async assertOrganizationReadAccess(
    db: Prisma.TransactionClient | PrismaService,
    userId: string,
    organizationId: string,
  ): Promise<{ id: string; verificationStatus: OrganizationVerificationStatus }> {
    const organization = await db.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, verificationStatus: true },
    });
    if (!organization) {
      throw new NotFoundException('Organization not found.');
    }

    const membership = await db.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId,
          userId,
        },
      },
      select: { role: true },
    });

    if (!membership) {
      throw new ForbiddenException('You are not a member of this organization.');
    }

    return organization;
  }

  private async assertOrganizationWriteAccess(
    db: Prisma.TransactionClient | PrismaService,
    userId: string,
    organizationId: string,
  ): Promise<{ id: string; verificationStatus: OrganizationVerificationStatus }> {
    const organization = await db.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, verificationStatus: true },
    });
    if (!organization) {
      throw new NotFoundException('Organization not found.');
    }

    const membership = await db.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId,
          userId,
        },
      },
      select: { role: true },
    });

    if (!membership) {
      throw new ForbiddenException('You are not a member of this organization.');
    }

    if (
      membership.role !== OrganizationMemberRole.OWNER &&
      membership.role !== OrganizationMemberRole.ADMIN
    ) {
      throw new ForbiddenException(
        'Only organization owners or admins can manage organization opportunities.',
      );
    }

    return organization;
  }

  private async validateCategoryId(
    tx: Prisma.TransactionClient,
    rawCategoryId: string,
  ): Promise<string> {
    const categoryId = this.validateId(rawCategoryId, 'category');
    const category = await tx.talentCategory.findUnique({
      where: { id: categoryId },
      select: { id: true, isActive: true },
    });
    if (!category || !category.isActive) {
      throw new BadRequestException('Selected category does not exist or is inactive.');
    }
    return category.id;
  }

  private parseFutureDeadline(rawIso: string): Date {
    const parsed = new Date(rawIso);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException('Deadline must be a valid ISO-8601 date.');
    }
    if (parsed <= new Date()) {
      throw new BadRequestException('Application deadline must be in the future.');
    }
    return parsed;
  }

  private validateId(rawId: string, label: string): string {
    const trimmed = rawId.trim();
    if (!ID_FORMAT_REGEX.test(trimmed)) {
      throw new BadRequestException(`Invalid ${label} identifier.`);
    }
    return trimmed;
  }

  private toRecruiterOpportunityResponse(
    record: OpportunityWithRelations,
  ): RecruiterOpportunityResponse {
    return {
      id: record.id,
      organizationId: record.organization.id,
      organizationName: record.organization.name,
      organizationSlug: record.organization.slug,
      organizationVerificationStatus: record.organization.verificationStatus,
      createdById: record.createdBy.id,
      createdByFullName: record.createdBy.fullName,
      type: record.type,
      title: record.title,
      description: record.description,
      requirements: record.requirements,
      category: record.category
        ? {
            id: record.category.id,
            slug: record.category.slug,
            name: record.category.name,
          }
        : null,
      location: record.location,
      isRemote: record.isRemote,
      compensationText: record.compensationText,
      deadlineAt: record.deadlineAt ? record.deadlineAt.toISOString() : null,
      status: record.status,
      publishedAt: record.publishedAt ? record.publishedAt.toISOString() : null,
      closedAt: record.closedAt ? record.closedAt.toISOString() : null,
      version: record.version,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }
}
