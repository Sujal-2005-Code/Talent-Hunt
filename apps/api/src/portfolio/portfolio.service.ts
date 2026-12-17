import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  ProfileVisibility,
  type Prisma,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreatePortfolioItemDto } from './dto/create-portfolio-item.dto';
import type { ReorderPortfolioItemsDto } from './dto/reorder-portfolio-items.dto';
import type { UpdatePortfolioItemDto } from './dto/update-portfolio-item.dto';

export interface OwnedPortfolioItemResponse {
  id: string;
  title: string;
  description: string | null;
  visibility: ProfileVisibility;
  sortOrder: number;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  category: {
    id: string;
    slug: string;
    name: string;
  } | null;
  media: {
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
  };
}

const PORTFOLIO_ITEM_INCLUDE = {
  category: {
    select: {
      id: true,
      slug: true,
      name: true,
      isActive: true,
    },
  },
  mediaAsset: {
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
} satisfies Prisma.PortfolioItemInclude;

type PortfolioItemWithRelations = Prisma.PortfolioItemGetPayload<{
  include: typeof PORTFOLIO_ITEM_INCLUDE;
}>;

@Injectable()
export class PortfolioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mediaService: MediaService,
  ) {}

  async getMyPortfolio(
    authUser: SessionAuthenticatedUser,
  ): Promise<{ items: OwnedPortfolioItemResponse[] }> {
    const items = await this.prisma.portfolioItem.findMany({
      where: { userId: authUser.id },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: PORTFOLIO_ITEM_INCLUDE,
    });

    return {
      items: items.map((item) => this.toOwnedResponse(item)),
    };
  }

  async getMyPortfolioItem(
    authUser: SessionAuthenticatedUser,
    itemId: string,
  ): Promise<{ item: OwnedPortfolioItemResponse }> {
    const item = await this.prisma.portfolioItem.findUnique({
      where: { id: itemId },
      include: PORTFOLIO_ITEM_INCLUDE,
    });

    if (!item) {
      throw new NotFoundException('Portfolio item not found.');
    }

    if (item.userId !== authUser.id) {
      throw new ForbiddenException('You do not have permission to access this portfolio item.');
    }

    return {
      item: this.toOwnedResponse(item),
    };
  }

  async createItem(
    authUser: SessionAuthenticatedUser,
    dto: CreatePortfolioItemDto,
  ): Promise<{ item: OwnedPortfolioItemResponse }> {
    await this.assertValidOwnedReadyMedia(authUser.id, dto.mediaAssetId);

    if (dto.categoryId) {
      await this.assertValidActiveCategory(dto.categoryId);
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const aggregate = await tx.portfolioItem.aggregate({
        where: { userId: authUser.id },
        _max: { sortOrder: true },
      });

      const nextSortOrder = (aggregate._max.sortOrder ?? -1) + 1;

      return tx.portfolioItem.create({
        data: {
          userId: authUser.id,
          title: dto.title,
          description: dto.description ?? null,
          mediaAssetId: dto.mediaAssetId,
          categoryId: dto.categoryId ?? null,
          tags: dto.tags ?? [],
          visibility: dto.visibility ?? ProfileVisibility.PRIVATE,
          sortOrder: nextSortOrder,
        },
        include: PORTFOLIO_ITEM_INCLUDE,
      });
    });

    return {
      item: this.toOwnedResponse(created),
    };
  }

  async updateItem(
    authUser: SessionAuthenticatedUser,
    itemId: string,
    dto: UpdatePortfolioItemDto,
  ): Promise<{ item: OwnedPortfolioItemResponse }> {
    const existing = await this.prisma.portfolioItem.findUnique({
      where: { id: itemId },
      select: {
        id: true,
        userId: true,
        mediaAssetId: true,
      },
    });

    if (!existing) {
      throw new NotFoundException('Portfolio item not found.');
    }

    if (existing.userId !== authUser.id) {
      throw new ForbiddenException('You do not have permission to modify this portfolio item.');
    }

    if (dto.mediaAssetId !== undefined) {
      await this.assertValidOwnedReadyMedia(authUser.id, dto.mediaAssetId);
    }

    if (dto.categoryId !== undefined && dto.categoryId !== null) {
      await this.assertValidActiveCategory(dto.categoryId);
    }

    const data: Prisma.PortfolioItemUncheckedUpdateInput = {};
    if (dto.title !== undefined) {
      data.title = dto.title;
    }
    if (dto.description !== undefined) {
      data.description = dto.description;
    }
    if (dto.mediaAssetId !== undefined) {
      data.mediaAssetId = dto.mediaAssetId;
    }
    if (dto.categoryId !== undefined) {
      data.categoryId = dto.categoryId;
    }
    if (dto.tags !== undefined) {
      data.tags = dto.tags;
    }
    if (dto.visibility !== undefined) {
      data.visibility = dto.visibility;
    }

    const updated = await this.prisma.portfolioItem.update({
      where: { id: existing.id },
      data,
      include: PORTFOLIO_ITEM_INCLUDE,
    });

    return {
      item: this.toOwnedResponse(updated),
    };
  }

  async reorderItems(
    authUser: SessionAuthenticatedUser,
    dto: ReorderPortfolioItemsDto,
  ): Promise<{ items: OwnedPortfolioItemResponse[] }> {
    const uniqueIds = new Set(dto.itemIds);
    if (uniqueIds.size !== dto.itemIds.length) {
      throw new BadRequestException('Duplicate portfolio item IDs are not permitted.');
    }

    const ownedItems = await this.prisma.portfolioItem.findMany({
      where: { userId: authUser.id },
      select: { id: true },
    });
    const ownedIdSet = new Set(ownedItems.map((item) => item.id));

    const foreignOrMissingIds = dto.itemIds.filter((id) => !ownedIdSet.has(id));
    if (foreignOrMissingIds.length > 0) {
      const existingForeign = await this.prisma.portfolioItem.findFirst({
        where: {
          id: { in: foreignOrMissingIds },
          userId: { not: authUser.id },
        },
        select: { id: true },
      });
      if (existingForeign) {
        throw new ForbiddenException(
          'You do not have permission to reorder another creator’s portfolio items.',
        );
      }
      throw new BadRequestException(
        'Reorder payload must reference valid portfolio items that belong to you.',
      );
    }

    if (dto.itemIds.length !== ownedItems.length) {
      throw new BadRequestException(
        'Reorder payload must include all of your portfolio items exactly once.',
      );
    }

    await this.prisma.$transaction(
      dto.itemIds.map((id, index) =>
        this.prisma.portfolioItem.update({
          where: { id },
          data: { sortOrder: index },
        }),
      ),
    );

    return this.getMyPortfolio(authUser);
  }

  async deleteItem(
    authUser: SessionAuthenticatedUser,
    itemId: string,
  ): Promise<{ deleted: true; id: string; mediaDeleted: boolean }> {
    const existing = await this.prisma.portfolioItem.findUnique({
      where: { id: itemId },
      select: {
        id: true,
        userId: true,
        mediaAssetId: true,
      },
    });

    if (!existing) {
      throw new NotFoundException('Portfolio item not found.');
    }

    if (existing.userId !== authUser.id) {
      throw new ForbiddenException('You do not have permission to delete this portfolio item.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.portfolioItem.delete({
        where: { id: existing.id },
      });

      const remaining = await tx.portfolioItem.findMany({
        where: { userId: authUser.id },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        select: { id: true },
      });

      for (let index = 0; index < remaining.length; index += 1) {
        const entry = remaining[index];
        if (!entry) continue;
        await tx.portfolioItem.update({
          where: { id: entry.id },
          data: { sortOrder: index },
        });
      }
    });

    const mediaDeleted = await this.mediaService.deleteUnreferencedAssetById(existing.mediaAssetId);

    return {
      deleted: true,
      id: existing.id,
      mediaDeleted,
    };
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
      throw new BadRequestException('Selected media asset was not found or has been deleted.');
    }

    if (asset.ownerId !== ownerId) {
      throw new ForbiddenException('You can only attach media assets that you own.');
    }

    if (asset.status !== MediaProcessingStatus.READY || !asset.secureUrl) {
      throw new BadRequestException(
        'Only completed, ready media uploads can be attached to a portfolio item.',
      );
    }

    if (
      asset.resourceType !== MediaResourceType.IMAGE &&
      asset.resourceType !== MediaResourceType.VIDEO
    ) {
      throw new BadRequestException('Unsupported media resource type for portfolio items.');
    }
  }

  private async assertValidActiveCategory(categoryId: string): Promise<void> {
    const category = await this.prisma.talentCategory.findUnique({
      where: { id: categoryId },
      select: { id: true, isActive: true },
    });

    if (!category || !category.isActive) {
      throw new BadRequestException('Selected talent category is invalid or inactive.');
    }
  }

  private toOwnedResponse(item: PortfolioItemWithRelations): OwnedPortfolioItemResponse {
    return {
      id: item.id,
      title: item.title,
      description: item.description ?? null,
      visibility: item.visibility,
      sortOrder: item.sortOrder,
      tags: [...item.tags],
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
      category:
        item.category && item.category.isActive
          ? {
              id: item.category.id,
              slug: item.category.slug,
              name: item.category.name,
            }
          : null,
      media: {
        id: item.mediaAsset.id,
        resourceType: item.mediaAsset.resourceType === MediaResourceType.VIDEO ? 'VIDEO' : 'IMAGE',
        category: item.mediaAsset.category,
        mediaUrl: item.mediaAsset.secureUrl ?? '',
        thumbnailUrl: item.mediaAsset.thumbnailUrl ?? null,
        mimeType: item.mediaAsset.mimeType,
        format: item.mediaAsset.format ?? null,
        sizeBytes: item.mediaAsset.sizeBytes,
        width: item.mediaAsset.width ?? null,
        height: item.mediaAsset.height ?? null,
        durationSec: item.mediaAsset.durationSec ?? null,
      },
    };
  }
}
