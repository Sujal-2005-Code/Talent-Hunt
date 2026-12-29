import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountStatus,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  OrganizationMemberRole,
  OrganizationType,
  OrganizationVerificationAuditAction,
  OrganizationVerificationStatus,
  Prisma,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import type { AddOrganizationMemberDto } from './dto/add-organization-member.dto';
import { type CreateOrganizationDto, ORGANIZATION_SLUG_REGEX } from './dto/create-organization.dto';
import type { ListAdminOrganizationsQueryDto } from './dto/list-admin-organizations-query.dto';
import type {
  ApproveOrganizationVerificationDto,
  RejectOrganizationVerificationDto,
} from './dto/review-organization-verification.dto';
import type { SubmitOrganizationVerificationDto } from './dto/submit-organization-verification.dto';
import type { UpdateOrganizationDto } from './dto/update-organization.dto';

const ID_FORMAT_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const RESERVED_ORGANIZATION_SLUGS = new Set([
  'me',
  'admin',
  'new',
  'create',
  'edit',
  'verify',
  'organizations',
  'api',
]);

const ALLOWED_LOGO_CATEGORIES = new Set<MediaCategory>([
  MediaCategory.GENERAL_TALENT,
  MediaCategory.PROFILE_AVATAR,
  MediaCategory.PORTFOLIO_PHOTO,
  MediaCategory.PORTFOLIO_ARTWORK,
  MediaCategory.PROFILE_COVER,
]);

export interface MyOrganizationResponse {
  id: string;
  slug: string;
  name: string;
  organizationType: OrganizationType;
  description: string | null;
  logoMediaId: string | null;
  logoUrl: string | null;
  websiteUrl: string | null;
  verificationStatus: OrganizationVerificationStatus;
  verifiedAt: string | null;
  verificationSubmittedAt: string | null;
  rejectionReason: string | null;
  ownerId: string;
  membershipRole: OrganizationMemberRole;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationMemberSummary {
  id: string;
  organizationId: string;
  userId: string;
  role: OrganizationMemberRole;
  fullName: string;
}

export interface OrganizationMemberResponse {
  id: string;
  organizationId: string;
  userId: string;
  role: OrganizationMemberRole;
  fullName: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicOrganizationResponse {
  slug: string;
  name: string;
  organizationType: OrganizationType;
  description: string | null;
  websiteUrl: string | null;
  logoUrl: string | null;
  verificationStatus: OrganizationVerificationStatus;
  verifiedAt: string | null;
  isVerified: boolean;
}

export interface OrganizationVerificationSubmissionResponse {
  organization: MyOrganizationResponse;
  verification: {
    contactEmail: string;
    evidenceUrl: string;
    summary: string;
    submittedAt: string;
    submittedById: string;
  };
}

export interface AdminOrganizationAuditItem {
  id: string;
  action: OrganizationVerificationAuditAction;
  previousStatus: OrganizationVerificationStatus;
  newStatus: OrganizationVerificationStatus;
  actorUserId: string;
  actorFullName: string;
  reason: string | null;
  evidenceReference: string | null;
  createdAt: string;
}

export interface AdminOrganizationSummary {
  id: string;
  slug: string;
  name: string;
  organizationType: OrganizationType;
  websiteUrl: string | null;
  verificationStatus: OrganizationVerificationStatus;
  verificationSubmittedAt: string | null;
  verifiedAt: string | null;
  ownerId: string;
  ownerFullName: string;
  createdAt: string;
}

export interface AdminOrganizationsListResponse {
  organizations: AdminOrganizationSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AdminOrganizationDetailResponse {
  organization: {
    id: string;
    slug: string;
    name: string;
    organizationType: OrganizationType;
    description: string | null;
    websiteUrl: string | null;
    logoUrl: string | null;
    verificationStatus: OrganizationVerificationStatus;
    verificationContactEmail: string | null;
    verificationEvidenceUrl: string | null;
    verificationSummary: string | null;
    verificationSubmittedAt: string | null;
    verificationSubmittedById: string | null;
    verifiedAt: string | null;
    verifiedById: string | null;
    rejectionReason: string | null;
    ownerId: string;
    ownerFullName: string;
    createdAt: string;
    updatedAt: string;
  };
  audits: AdminOrganizationAuditItem[];
}

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  async createOrganization(
    authUser: SessionAuthenticatedUser,
    dto: CreateOrganizationDto,
  ): Promise<{ organization: MyOrganizationResponse }> {
    const slug = dto.slug.trim().toLowerCase();
    if (!ORGANIZATION_SLUG_REGEX.test(slug) || RESERVED_ORGANIZATION_SLUGS.has(slug)) {
      throw new BadRequestException('This organization slug is reserved or invalid.');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        if (dto.logoMediaId !== undefined) {
          await this.validateLogoMediaAsset(tx, authUser.id, dto.logoMediaId);
        }

        const created = await tx.organization.create({
          data: {
            slug,
            name: dto.name,
            organizationType: dto.organizationType,
            description: dto.description ?? null,
            websiteUrl: dto.websiteUrl ?? null,
            logoMediaId: dto.logoMediaId ?? null,
            verificationStatus: OrganizationVerificationStatus.UNVERIFIED,
            ownerId: authUser.id,
          },
          include: {
            logoMedia: {
              select: {
                secureUrl: true,
                status: true,
                deletedAt: true,
              },
            },
          },
        });

        await tx.organizationMember.create({
          data: {
            organizationId: created.id,
            userId: authUser.id,
            role: OrganizationMemberRole.OWNER,
          },
        });

        return {
          organization: this.toMyOrganizationResponse(created, OrganizationMemberRole.OWNER),
        };
      });
    } catch (error) {
      this.rethrowKnownPrismaError(error);
      throw error;
    }
  }

  async listMyOrganizations(
    authUser: SessionAuthenticatedUser,
  ): Promise<{ organizations: MyOrganizationResponse[] }> {
    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId: authUser.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        role: true,
        organization: {
          include: {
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
    });

    return {
      organizations: memberships.map((item) =>
        this.toMyOrganizationResponse(item.organization, item.role),
      ),
    };
  }

  async updateOrganization(
    authUser: SessionAuthenticatedUser,
    rawOrganizationId: string,
    dto: UpdateOrganizationDto,
  ): Promise<{ organization: MyOrganizationResponse }> {
    const organizationId = this.validateId(rawOrganizationId, 'organization');

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.organization.findUnique({
        where: { id: organizationId },
        select: { id: true },
      });

      if (!existing) {
        throw new NotFoundException('Organization not found.');
      }

      const membership = await tx.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId,
            userId: authUser.id,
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
          'Only organization owners or admins can update organization details.',
        );
      }

      if (dto.logoMediaId !== undefined && dto.logoMediaId !== null) {
        await this.validateLogoMediaAsset(tx, authUser.id, dto.logoMediaId);
      }

      const updated = await tx.organization.update({
        where: { id: organizationId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.organizationType !== undefined ? { organizationType: dto.organizationType } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.websiteUrl !== undefined ? { websiteUrl: dto.websiteUrl } : {}),
          ...(dto.logoMediaId !== undefined ? { logoMediaId: dto.logoMediaId } : {}),
        },
        include: {
          logoMedia: {
            select: {
              secureUrl: true,
              status: true,
              deletedAt: true,
            },
          },
        },
      });

      return {
        organization: this.toMyOrganizationResponse(updated, membership.role),
      };
    });
  }

  async addMember(
    authUser: SessionAuthenticatedUser,
    rawOrganizationId: string,
    dto: AddOrganizationMemberDto,
  ): Promise<{ member: OrganizationMemberResponse }> {
    const organizationId = this.validateId(rawOrganizationId, 'organization');

    if (!dto.userId && !dto.email) {
      throw new BadRequestException('Either userId or email is required.');
    }

    if ((dto.role as OrganizationMemberRole) === OrganizationMemberRole.OWNER) {
      throw new BadRequestException('OWNER role cannot be assigned through this endpoint.');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const organization = await tx.organization.findUnique({
          where: { id: organizationId },
          select: { id: true },
        });
        if (!organization) {
          throw new NotFoundException('Organization not found.');
        }

        const actorMembership = await tx.organizationMember.findUnique({
          where: {
            organizationId_userId: {
              organizationId,
              userId: authUser.id,
            },
          },
          select: { role: true },
        });

        if (!actorMembership) {
          throw new ForbiddenException('You are not a member of this organization.');
        }

        if (actorMembership.role !== OrganizationMemberRole.OWNER) {
          throw new ForbiddenException('Only organization owners can add members.');
        }

        const targetUser = dto.userId
          ? await tx.user.findUnique({
              where: { id: dto.userId },
              select: { id: true, fullName: true, email: true, status: true },
            })
          : await tx.user.findUnique({
              where: { email: dto.email },
              select: { id: true, fullName: true, email: true, status: true },
            });

        if (!targetUser || targetUser.status !== AccountStatus.ACTIVE) {
          throw new NotFoundException('Target user not found.');
        }

        const existingMember = await tx.organizationMember.findUnique({
          where: {
            organizationId_userId: {
              organizationId,
              userId: targetUser.id,
            },
          },
          select: { id: true },
        });

        if (existingMember) {
          throw new ConflictException('User is already a member of this organization.');
        }

        const created = await tx.organizationMember.create({
          data: {
            organizationId,
            userId: targetUser.id,
            role: dto.role,
          },
          select: {
            id: true,
            organizationId: true,
            userId: true,
            role: true,
            createdAt: true,
            updatedAt: true,
          },
        });

        return {
          member: {
            id: created.id,
            organizationId: created.organizationId,
            userId: created.userId,
            role: created.role,
            fullName: targetUser.fullName,
            email: targetUser.email,
            createdAt: created.createdAt.toISOString(),
            updatedAt: created.updatedAt.toISOString(),
          },
        };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('User is already a member of this organization.');
      }
      throw error;
    }
  }

  async removeMember(
    authUser: SessionAuthenticatedUser,
    rawOrganizationId: string,
    rawMemberId: string,
  ): Promise<{ removedMemberId: string }> {
    const organizationId = this.validateId(rawOrganizationId, 'organization');
    const memberId = this.validateId(rawMemberId, 'member');

    return this.prisma.$transaction(async (tx) => {
      const organization = await tx.organization.findUnique({
        where: { id: organizationId },
        select: { id: true },
      });
      if (!organization) {
        throw new NotFoundException('Organization not found.');
      }

      const actorMembership = await tx.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId,
            userId: authUser.id,
          },
        },
        select: { role: true },
      });

      if (!actorMembership) {
        throw new ForbiddenException('You are not a member of this organization.');
      }

      if (actorMembership.role !== OrganizationMemberRole.OWNER) {
        throw new ForbiddenException('Only organization owners can remove members.');
      }

      const targetMember = await tx.organizationMember.findFirst({
        where: {
          id: memberId,
          organizationId,
        },
        select: {
          id: true,
          role: true,
        },
      });

      if (!targetMember) {
        throw new NotFoundException('Organization member not found.');
      }

      if (targetMember.role === OrganizationMemberRole.OWNER) {
        const ownerCount = await tx.organizationMember.count({
          where: {
            organizationId,
            role: OrganizationMemberRole.OWNER,
          },
        });
        if (ownerCount <= 1) {
          throw new ConflictException('Cannot remove the sole organization owner.');
        }
      }

      const deleted = await tx.organizationMember.deleteMany({
        where: {
          id: targetMember.id,
          organizationId,
        },
      });

      if (deleted.count === 0) {
        throw new NotFoundException('Organization member not found.');
      }

      return { removedMemberId: targetMember.id };
    });
  }

  async listMembers(
    authUser: SessionAuthenticatedUser,
    rawOrganizationId: string,
  ): Promise<{ members: OrganizationMemberSummary[] }> {
    const organizationId = this.validateId(rawOrganizationId, 'organization');

    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true },
    });
    if (!organization) {
      throw new NotFoundException('Organization not found.');
    }

    const membership = await this.prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId,
          userId: authUser.id,
        },
      },
      select: { role: true },
    });

    if (!membership) {
      throw new ForbiddenException('You are not a member of this organization.');
    }

    const rows = await this.prisma.organizationMember.findMany({
      where: { organizationId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        organizationId: true,
        userId: true,
        role: true,
        user: {
          select: {
            fullName: true,
          },
        },
      },
    });

    return {
      members: rows.map((row) => ({
        id: row.id,
        organizationId: row.organizationId,
        userId: row.userId,
        role: row.role,
        fullName: row.user.fullName,
      })),
    };
  }

  async getPublicOrganizationBySlug(rawSlug: string): Promise<PublicOrganizationResponse> {
    const slug = rawSlug.trim().toLowerCase();
    if (!ORGANIZATION_SLUG_REGEX.test(slug) || RESERVED_ORGANIZATION_SLUGS.has(slug)) {
      throw new NotFoundException('Organization not found.');
    }

    const organization = await this.prisma.organization.findUnique({
      where: { slug },
      select: {
        slug: true,
        name: true,
        organizationType: true,
        description: true,
        websiteUrl: true,
        verificationStatus: true,
        verifiedAt: true,
        logoMedia: {
          select: {
            secureUrl: true,
            status: true,
            deletedAt: true,
          },
        },
      },
    });

    if (!organization) {
      throw new NotFoundException('Organization not found.');
    }

    const logoUrl =
      organization.logoMedia &&
      organization.logoMedia.deletedAt === null &&
      organization.logoMedia.status === MediaProcessingStatus.READY
        ? (organization.logoMedia.secureUrl ?? null)
        : null;

    return {
      slug: organization.slug,
      name: organization.name,
      organizationType: organization.organizationType,
      description: organization.description,
      websiteUrl: organization.websiteUrl,
      logoUrl,
      verificationStatus: organization.verificationStatus,
      verifiedAt: organization.verifiedAt ? organization.verifiedAt.toISOString() : null,
      isVerified: organization.verificationStatus === OrganizationVerificationStatus.VERIFIED,
    };
  }

  private async validateLogoMediaAsset(
    tx: Prisma.TransactionClient,
    actorUserId: string,
    logoMediaId: string,
  ): Promise<void> {
    const asset = await tx.mediaAsset.findUnique({
      where: { id: logoMediaId },
      select: {
        id: true,
        ownerId: true,
        status: true,
        resourceType: true,
        category: true,
        deletedAt: true,
      },
    });

    if (!asset || asset.deletedAt !== null) {
      throw new BadRequestException('Logo media asset does not exist.');
    }

    if (asset.ownerId !== actorUserId) {
      throw new ForbiddenException('You do not have permission to attach this media asset.');
    }

    if (asset.status !== MediaProcessingStatus.READY) {
      throw new BadRequestException('Logo media asset must be in READY state.');
    }

    if (asset.resourceType !== MediaResourceType.IMAGE) {
      throw new BadRequestException('Organization logo media must be an IMAGE asset.');
    }

    if (!ALLOWED_LOGO_CATEGORIES.has(asset.category)) {
      throw new BadRequestException('Invalid media category for organization logo.');
    }
  }

  private toMyOrganizationResponse(
    record: {
      id: string;
      slug: string;
      name: string;
      organizationType: OrganizationType;
      description: string | null;
      logoMediaId: string | null;
      websiteUrl: string | null;
      verificationStatus: OrganizationVerificationStatus;
      verifiedAt: Date | null;
      verificationSubmittedAt: Date | null;
      rejectionReason: string | null;
      ownerId: string;
      createdAt: Date;
      updatedAt: Date;
      logoMedia: {
        secureUrl: string | null;
        status: MediaProcessingStatus;
        deletedAt: Date | null;
      } | null;
    },
    membershipRole: OrganizationMemberRole,
  ): MyOrganizationResponse {
    const logoUrl =
      record.logoMedia &&
      record.logoMedia.deletedAt === null &&
      record.logoMedia.status === MediaProcessingStatus.READY
        ? (record.logoMedia.secureUrl ?? null)
        : null;
    const canViewVerificationDetails =
      membershipRole === OrganizationMemberRole.OWNER ||
      membershipRole === OrganizationMemberRole.ADMIN;

    return {
      id: record.id,
      slug: record.slug,
      name: record.name,
      organizationType: record.organizationType,
      description: record.description,
      logoMediaId: record.logoMediaId,
      logoUrl,
      websiteUrl: record.websiteUrl,
      verificationStatus: record.verificationStatus,
      verifiedAt: record.verifiedAt ? record.verifiedAt.toISOString() : null,
      verificationSubmittedAt:
        canViewVerificationDetails && record.verificationSubmittedAt
          ? record.verificationSubmittedAt.toISOString()
          : null,
      rejectionReason: canViewVerificationDetails ? (record.rejectionReason ?? null) : null,
      ownerId: record.ownerId,
      membershipRole,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  private validateId(rawId: string, label: string): string {
    const trimmed = rawId.trim();
    if (!ID_FORMAT_REGEX.test(trimmed)) {
      throw new BadRequestException(`Invalid ${label} identifier.`);
    }
    return trimmed;
  }

  async submitVerification(
    authUser: SessionAuthenticatedUser,
    rawOrganizationId: string,
    dto: SubmitOrganizationVerificationDto,
  ): Promise<OrganizationVerificationSubmissionResponse> {
    const organizationId = this.validateId(rawOrganizationId, 'organization');

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          verificationStatus: OrganizationVerificationStatus;
        }>
      >`
        SELECT id, verification_status AS "verificationStatus"
        FROM organizations
        WHERE id = ${organizationId}
        FOR UPDATE
      `;

      const existing = locked[0];
      if (!existing) {
        throw new NotFoundException('Organization not found.');
      }

      const membership = await tx.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId,
            userId: authUser.id,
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
          'Only organization owners or admins can submit verification requests.',
        );
      }

      if (existing.verificationStatus === OrganizationVerificationStatus.PENDING) {
        throw new ConflictException('Organization verification is already pending review.');
      }

      if (existing.verificationStatus === OrganizationVerificationStatus.VERIFIED) {
        throw new ConflictException('Organization is already verified.');
      }

      const now = new Date();
      const auditAction =
        existing.verificationStatus === OrganizationVerificationStatus.REJECTED
          ? OrganizationVerificationAuditAction.RESUBMITTED
          : OrganizationVerificationAuditAction.SUBMITTED;

      const updated = await tx.organization.update({
        where: { id: organizationId },
        data: {
          verificationStatus: OrganizationVerificationStatus.PENDING,
          verificationContactEmail: dto.contactEmail,
          verificationEvidenceUrl: dto.evidenceUrl,
          verificationSummary: dto.summary,
          verificationSubmittedAt: now,
          verificationSubmittedById: authUser.id,
          rejectionReason: null,
        },
        include: {
          logoMedia: {
            select: {
              secureUrl: true,
              status: true,
              deletedAt: true,
            },
          },
        },
      });

      await tx.organizationVerificationAuditLog.create({
        data: {
          organizationId,
          actorUserId: authUser.id,
          action: auditAction,
          previousStatus: existing.verificationStatus,
          newStatus: OrganizationVerificationStatus.PENDING,
          evidenceReference: dto.evidenceUrl,
        },
      });

      return {
        organization: this.toMyOrganizationResponse(updated, membership.role),
        verification: {
          contactEmail: dto.contactEmail,
          evidenceUrl: dto.evidenceUrl,
          summary: dto.summary,
          submittedAt: now.toISOString(),
          submittedById: authUser.id,
        },
      };
    });
  }

  async listAdminOrganizations(
    query: ListAdminOrganizationsQueryDto,
  ): Promise<AdminOrganizationsListResponse> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.OrganizationWhereInput = {
      verificationStatus: query.status ?? OrganizationVerificationStatus.PENDING,
    };

    const [total, rows] = await Promise.all([
      this.prisma.organization.count({ where }),
      this.prisma.organization.findMany({
        where,
        orderBy: [{ verificationSubmittedAt: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          slug: true,
          name: true,
          organizationType: true,
          websiteUrl: true,
          verificationStatus: true,
          verificationSubmittedAt: true,
          verifiedAt: true,
          ownerId: true,
          createdAt: true,
          owner: {
            select: {
              fullName: true,
            },
          },
        },
      }),
    ]);

    return {
      organizations: rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        name: row.name,
        organizationType: row.organizationType,
        websiteUrl: row.websiteUrl,
        verificationStatus: row.verificationStatus,
        verificationSubmittedAt: row.verificationSubmittedAt
          ? row.verificationSubmittedAt.toISOString()
          : null,
        verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
        ownerId: row.ownerId,
        ownerFullName: row.owner.fullName,
        createdAt: row.createdAt.toISOString(),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async getAdminOrganizationDetail(
    rawOrganizationId: string,
  ): Promise<AdminOrganizationDetailResponse> {
    const organizationId = this.validateId(rawOrganizationId, 'organization');
    return this.queryAdminOrganizationDetail(this.prisma, organizationId);
  }

  async approveVerification(
    authUser: SessionAuthenticatedUser,
    rawOrganizationId: string,
    dto: ApproveOrganizationVerificationDto = {},
  ): Promise<AdminOrganizationDetailResponse> {
    const organizationId = this.validateId(rawOrganizationId, 'organization');

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          ownerId: string;
          verificationSubmittedById: string | null;
          verificationStatus: OrganizationVerificationStatus;
          verificationEvidenceUrl: string | null;
        }>
      >`
        SELECT
          id,
          owner_id AS "ownerId",
          verification_submitted_by_id AS "verificationSubmittedById",
          verification_status AS "verificationStatus",
          verification_evidence_url AS "verificationEvidenceUrl"
        FROM organizations
        WHERE id = ${organizationId}
        FOR UPDATE
      `;

      const existing = locked[0];
      if (!existing) {
        throw new NotFoundException('Organization not found.');
      }

      await this.assertNoSelfVerificationReview(tx, authUser.id, existing);

      if (existing.verificationStatus !== OrganizationVerificationStatus.PENDING) {
        throw new ConflictException(
          `Only PENDING organizations can be approved (current status: ${existing.verificationStatus}).`,
        );
      }

      const now = new Date();
      await tx.organization.update({
        where: { id: organizationId },
        data: {
          verificationStatus: OrganizationVerificationStatus.VERIFIED,
          verifiedAt: now,
          verifiedById: authUser.id,
          rejectionReason: null,
        },
      });

      await tx.organizationVerificationAuditLog.create({
        data: {
          organizationId,
          actorUserId: authUser.id,
          action: OrganizationVerificationAuditAction.APPROVED,
          previousStatus: existing.verificationStatus,
          newStatus: OrganizationVerificationStatus.VERIFIED,
          reason: dto.note ?? null,
          evidenceReference: existing.verificationEvidenceUrl,
        },
      });

      return this.queryAdminOrganizationDetail(tx, organizationId);
    });
  }

  async rejectVerification(
    authUser: SessionAuthenticatedUser,
    rawOrganizationId: string,
    dto: RejectOrganizationVerificationDto,
  ): Promise<AdminOrganizationDetailResponse> {
    const organizationId = this.validateId(rawOrganizationId, 'organization');

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          ownerId: string;
          verificationSubmittedById: string | null;
          verificationStatus: OrganizationVerificationStatus;
          verificationEvidenceUrl: string | null;
        }>
      >`
        SELECT
          id,
          owner_id AS "ownerId",
          verification_submitted_by_id AS "verificationSubmittedById",
          verification_status AS "verificationStatus",
          verification_evidence_url AS "verificationEvidenceUrl"
        FROM organizations
        WHERE id = ${organizationId}
        FOR UPDATE
      `;

      const existing = locked[0];
      if (!existing) {
        throw new NotFoundException('Organization not found.');
      }

      await this.assertNoSelfVerificationReview(tx, authUser.id, existing);

      if (existing.verificationStatus !== OrganizationVerificationStatus.PENDING) {
        throw new ConflictException(
          `Only PENDING organizations can be rejected (current status: ${existing.verificationStatus}).`,
        );
      }

      await tx.organization.update({
        where: { id: organizationId },
        data: {
          verificationStatus: OrganizationVerificationStatus.REJECTED,
          verifiedAt: null,
          verifiedById: null,
          rejectionReason: dto.reason,
        },
      });

      await tx.organizationVerificationAuditLog.create({
        data: {
          organizationId,
          actorUserId: authUser.id,
          action: OrganizationVerificationAuditAction.REJECTED,
          previousStatus: existing.verificationStatus,
          newStatus: OrganizationVerificationStatus.REJECTED,
          reason: dto.reason,
          evidenceReference: existing.verificationEvidenceUrl,
        },
      });

      return this.queryAdminOrganizationDetail(tx, organizationId);
    });
  }

  private async assertNoSelfVerificationReview(
    tx: Prisma.TransactionClient,
    reviewerUserId: string,
    org: {
      id: string;
      ownerId: string;
      verificationSubmittedById: string | null;
    },
  ): Promise<void> {
    if (org.ownerId === reviewerUserId || org.verificationSubmittedById === reviewerUserId) {
      throw new ForbiddenException(
        'Conflict of interest: organization owners or submitters cannot review their own verification.',
      );
    }

    const member = await tx.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: org.id,
          userId: reviewerUserId,
        },
      },
      select: { id: true },
    });

    if (member) {
      throw new ForbiddenException(
        'Conflict of interest: organization members cannot review verification for their own organization.',
      );
    }
  }

  private async queryAdminOrganizationDetail(
    db: Prisma.TransactionClient | PrismaService,
    organizationId: string,
  ): Promise<AdminOrganizationDetailResponse> {
    const org = await db.organization.findUnique({
      where: { id: organizationId },
      include: {
        owner: {
          select: { fullName: true },
        },
        logoMedia: {
          select: {
            secureUrl: true,
            status: true,
            deletedAt: true,
          },
        },
        verificationAudits: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          include: {
            actor: {
              select: { fullName: true },
            },
          },
        },
      },
    });

    if (!org) {
      throw new NotFoundException('Organization not found.');
    }

    const logoUrl =
      org.logoMedia &&
      org.logoMedia.deletedAt === null &&
      org.logoMedia.status === MediaProcessingStatus.READY
        ? (org.logoMedia.secureUrl ?? null)
        : null;

    return {
      organization: {
        id: org.id,
        slug: org.slug,
        name: org.name,
        organizationType: org.organizationType,
        description: org.description,
        websiteUrl: org.websiteUrl,
        logoUrl,
        verificationStatus: org.verificationStatus,
        verificationContactEmail: org.verificationContactEmail,
        verificationEvidenceUrl: org.verificationEvidenceUrl,
        verificationSummary: org.verificationSummary,
        verificationSubmittedAt: org.verificationSubmittedAt
          ? org.verificationSubmittedAt.toISOString()
          : null,
        verificationSubmittedById: org.verificationSubmittedById,
        verifiedAt: org.verifiedAt ? org.verifiedAt.toISOString() : null,
        verifiedById: org.verifiedById,
        rejectionReason: org.rejectionReason,
        ownerId: org.ownerId,
        ownerFullName: org.owner.fullName,
        createdAt: org.createdAt.toISOString(),
        updatedAt: org.updatedAt.toISOString(),
      },
      audits: org.verificationAudits.map((audit) => ({
        id: audit.id,
        action: audit.action,
        previousStatus: audit.previousStatus,
        newStatus: audit.newStatus,
        actorUserId: audit.actorUserId,
        actorFullName: audit.actor.fullName,
        reason: audit.reason,
        evidenceReference: audit.evidenceReference,
        createdAt: audit.createdAt.toISOString(),
      })),
    };
  }

  private rethrowKnownPrismaError(error: unknown): void {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException('An organization with this slug already exists.');
    }
  }
}
