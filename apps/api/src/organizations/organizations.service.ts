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
  OrganizationVerificationStatus,
  Prisma,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import type { AddOrganizationMemberDto } from './dto/add-organization-member.dto';
import { type CreateOrganizationDto, ORGANIZATION_SLUG_REGEX } from './dto/create-organization.dto';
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
  ownerId: string;
  membershipRole: OrganizationMemberRole;
  createdAt: string;
  updatedAt: string;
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

  private rethrowKnownPrismaError(error: unknown): void {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException('An organization with this slug already exists.');
    }
  }
}
