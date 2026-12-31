import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  OpportunityStatus,
  OpportunityType,
  OrganizationMemberRole,
  OrganizationVerificationStatus,
  Prisma,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOpportunityDto } from './dto/create-opportunity.dto';
import { ListRecruiterOpportunitiesQueryDto } from './dto/list-recruiter-opportunities-query.dto';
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
