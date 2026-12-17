import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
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
import type { CreatePostDto } from './dto/create-post.dto';
import type { UpdatePostDto } from './dto/update-post.dto';

export interface PostMediaAttachmentResponse {
  id: string;
  mediaAssetId: string;
  sortOrder: number;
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

export interface OwnedPostResponse {
  id: string;
  caption: string;
  visibility: ProfileVisibility;
  likeCount: number;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
  category: {
    id: string;
    slug: string;
    name: string;
  } | null;
  media: PostMediaAttachmentResponse[];
}

const POST_INCLUDE = {
  category: {
    select: {
      id: true,
      slug: true,
      name: true,
      isActive: true,
    },
  },
  mediaAttachments: {
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      mediaAssetId: true,
      sortOrder: true,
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
    },
  },
} satisfies Prisma.PostInclude;

type PostWithRelations = Prisma.PostGetPayload<{
  include: typeof POST_INCLUDE;
}>;

@Injectable()
export class PostsService {
  private readonly logger = new Logger(PostsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mediaService: MediaService,
  ) {}

  async getMyPosts(authUser: SessionAuthenticatedUser): Promise<{ posts: OwnedPostResponse[] }> {
    const posts = await this.prisma.post.findMany({
      where: {
        authorId: authUser.id,
        deletedAt: null,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: POST_INCLUDE,
    });

    return {
      posts: posts.map((post) => this.toOwnedResponse(post)),
    };
  }

  async getMyPostById(
    authUser: SessionAuthenticatedUser,
    postId: string,
  ): Promise<{ post: OwnedPostResponse }> {
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      include: POST_INCLUDE,
    });

    if (!post || post.deletedAt !== null) {
      throw new NotFoundException('Post not found.');
    }

    if (post.authorId !== authUser.id) {
      throw new ForbiddenException('You do not have permission to access this post.');
    }

    return {
      post: this.toOwnedResponse(post),
    };
  }

  async createPost(
    authUser: SessionAuthenticatedUser,
    dto: CreatePostDto,
  ): Promise<{ post: OwnedPostResponse }> {
    await this.assertValidOwnedReadyMediaList(authUser.id, dto.mediaAssetIds);

    if (dto.categoryId) {
      await this.assertValidActiveCategory(dto.categoryId);
    }

    const created = await this.prisma.$transaction(async (tx) =>
      tx.post.create({
        data: {
          authorId: authUser.id,
          caption: dto.caption,
          categoryId: dto.categoryId ?? null,
          visibility: dto.visibility ?? ProfileVisibility.PUBLIC,
          mediaAttachments: {
            create: dto.mediaAssetIds.map((mediaAssetId, index) => ({
              mediaAssetId,
              sortOrder: index,
            })),
          },
        },
        include: POST_INCLUDE,
      }),
    );

    return {
      post: this.toOwnedResponse(created),
    };
  }

  async updatePost(
    authUser: SessionAuthenticatedUser,
    postId: string,
    dto: UpdatePostDto,
  ): Promise<{ post: OwnedPostResponse }> {
    const existing = await this.prisma.post.findUnique({
      where: { id: postId },
      select: {
        id: true,
        authorId: true,
        deletedAt: true,
        mediaAttachments: {
          select: {
            mediaAssetId: true,
          },
        },
      },
    });

    if (!existing || existing.deletedAt !== null) {
      throw new NotFoundException('Post not found.');
    }

    if (existing.authorId !== authUser.id) {
      throw new ForbiddenException('You do not have permission to modify this post.');
    }

    if (dto.categoryId !== undefined && dto.categoryId !== null) {
      await this.assertValidActiveCategory(dto.categoryId);
    }

    if (dto.mediaAssetIds !== undefined) {
      await this.assertValidOwnedReadyMediaList(authUser.id, dto.mediaAssetIds);
    }

    const previousAssetIds = existing.mediaAttachments.map((item) => item.mediaAssetId);
    const nextAssetSet = dto.mediaAssetIds ? new Set(dto.mediaAssetIds) : null;
    const removedAssetIds = nextAssetSet
      ? previousAssetIds.filter((assetId) => !nextAssetSet.has(assetId))
      : [];

    const updated = await this.prisma.$transaction(async (tx) => {
      const data: Prisma.PostUncheckedUpdateInput = {};
      if (dto.caption !== undefined) data.caption = dto.caption;
      if (dto.categoryId !== undefined) data.categoryId = dto.categoryId;
      if (dto.visibility !== undefined) data.visibility = dto.visibility;

      if (dto.mediaAssetIds !== undefined) {
        await tx.postMedia.deleteMany({
          where: { postId: existing.id },
        });
        await tx.postMedia.createMany({
          data: dto.mediaAssetIds.map((mediaAssetId, index) => ({
            postId: existing.id,
            mediaAssetId,
            sortOrder: index,
          })),
        });
      }

      return tx.post.update({
        where: { id: existing.id },
        data,
        include: POST_INCLUDE,
      });
    });

    for (const removedId of removedAssetIds) {
      try {
        await this.mediaService.deleteUnreferencedAssetById(removedId);
      } catch (error) {
        this.logger.warn(
          `Post updated, but cleanup for detached media asset ${removedId} failed: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      }
    }

    return {
      post: this.toOwnedResponse(updated),
    };
  }

  async deletePost(
    authUser: SessionAuthenticatedUser,
    postId: string,
  ): Promise<{ deleted: true; id: string; deletedMediaAssetIds: string[] }> {
    const existing = await this.prisma.post.findUnique({
      where: { id: postId },
      select: {
        id: true,
        authorId: true,
        deletedAt: true,
        mediaAttachments: {
          select: {
            mediaAssetId: true,
          },
        },
      },
    });

    if (!existing || existing.deletedAt !== null) {
      throw new NotFoundException('Post not found.');
    }

    if (existing.authorId !== authUser.id) {
      throw new ForbiddenException('You do not have permission to delete this post.');
    }

    const detachedAssetIds = existing.mediaAttachments.map((item) => item.mediaAssetId);

    await this.prisma.$transaction(async (tx) => {
      await tx.postMedia.deleteMany({
        where: { postId: existing.id },
      });
      await tx.post.update({
        where: { id: existing.id },
        data: { deletedAt: new Date() },
      });
    });

    const deletedMediaAssetIds: string[] = [];
    for (const assetId of detachedAssetIds) {
      try {
        const deleted = await this.mediaService.deleteUnreferencedAssetById(assetId);
        if (deleted) {
          deletedMediaAssetIds.push(assetId);
        }
      } catch (error) {
        this.logger.warn(
          `Post soft-deleted, but cleanup for media asset ${assetId} failed: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      }
    }

    return {
      deleted: true,
      id: existing.id,
      deletedMediaAssetIds,
    };
  }

  private async assertValidOwnedReadyMediaList(
    ownerId: string,
    mediaAssetIds: readonly string[],
  ): Promise<void> {
    if (mediaAssetIds.length < 1 || mediaAssetIds.length > 10) {
      throw new BadRequestException('A post must include between 1 and 10 media attachments.');
    }

    const uniqueIds = new Set(mediaAssetIds);
    if (uniqueIds.size !== mediaAssetIds.length) {
      throw new BadRequestException('Duplicate media attachments are not permitted in a post.');
    }

    for (const mediaAssetId of mediaAssetIds) {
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
          'Only completed, ready media uploads can be attached to a post.',
        );
      }

      if (
        asset.resourceType !== MediaResourceType.IMAGE &&
        asset.resourceType !== MediaResourceType.VIDEO
      ) {
        throw new BadRequestException('Unsupported media resource type for post attachments.');
      }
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

  private toOwnedResponse(post: PostWithRelations): OwnedPostResponse {
    return {
      id: post.id,
      caption: post.caption,
      visibility: post.visibility,
      likeCount: post.likeCount,
      commentCount: post.commentCount,
      createdAt: post.createdAt.toISOString(),
      updatedAt: post.updatedAt.toISOString(),
      category:
        post.category && post.category.isActive
          ? {
              id: post.category.id,
              slug: post.category.slug,
              name: post.category.name,
            }
          : null,
      media: post.mediaAttachments.map((attachment) => ({
        id: attachment.id,
        mediaAssetId: attachment.mediaAssetId,
        sortOrder: attachment.sortOrder,
        resourceType:
          attachment.mediaAsset.resourceType === MediaResourceType.VIDEO ? 'VIDEO' : 'IMAGE',
        category: attachment.mediaAsset.category,
        mediaUrl: attachment.mediaAsset.secureUrl ?? '',
        thumbnailUrl: attachment.mediaAsset.thumbnailUrl ?? null,
        mimeType: attachment.mediaAsset.mimeType,
        format: attachment.mediaAsset.format ?? null,
        sizeBytes: attachment.mediaAsset.sizeBytes,
        width: attachment.mediaAsset.width ?? null,
        height: attachment.mediaAsset.height ?? null,
        durationSec: attachment.mediaAsset.durationSec ?? null,
      })),
    };
  }
}
