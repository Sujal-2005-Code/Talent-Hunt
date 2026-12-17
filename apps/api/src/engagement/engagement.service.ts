import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { DEFAULT_FEED_LIMIT, MAX_FEED_LIMIT } from '../feed/dto/feed-query.dto';
import {
  decodeTimeIdCursor,
  encodeTimeIdCursor,
  PUBLIC_ELIGIBLE_POST_WHERE,
  PUBLIC_FEED_POST_SELECT,
  toPublicFeedPost,
  type PublicFeedResponse,
} from '../feed/feed-post.utils';
import { PrismaService } from '../prisma/prisma.service';
import type { SavedQueryDto } from './dto/saved-query.dto';

export interface LikeMutationResponse {
  liked: boolean;
  likeCount: number;
}

export interface BookmarkMutationResponse {
  bookmarked: boolean;
}

@Injectable()
export class EngagementService {
  constructor(private readonly prisma: PrismaService) {}

  async likePost(
    authUser: SessionAuthenticatedUser,
    postId: string,
  ): Promise<LikeMutationResponse> {
    const normalizedPostId = postId.trim();

    return this.prisma.$transaction(async (tx) => {
      const post = await this.assertPublicEligiblePost(tx, normalizedPostId);

      const inserted = await tx.postLike.createMany({
        data: [{ postId: normalizedPostId, userId: authUser.id }],
        skipDuplicates: true,
      });

      if (inserted.count === 1) {
        const updated = await tx.post.update({
          where: { id: normalizedPostId },
          data: { likeCount: { increment: 1 } },
          select: { likeCount: true },
        });
        return {
          liked: true,
          likeCount: updated.likeCount,
        };
      }

      const current = await tx.post.findUnique({
        where: { id: normalizedPostId },
        select: { likeCount: true },
      });

      return {
        liked: true,
        likeCount: current?.likeCount ?? post.likeCount,
      };
    });
  }

  async unlikePost(
    authUser: SessionAuthenticatedUser,
    postId: string,
  ): Promise<LikeMutationResponse> {
    const normalizedPostId = postId.trim();

    return this.prisma.$transaction(async (tx) => {
      const post = await this.assertPublicEligiblePost(tx, normalizedPostId);

      const deleted = await tx.postLike.deleteMany({
        where: {
          postId: normalizedPostId,
          userId: authUser.id,
        },
      });

      if (deleted.count === 1) {
        const rows = await tx.$queryRaw<Array<{ like_count: number }>>(
          Prisma.sql`UPDATE "posts" SET "like_count" = GREATEST("like_count" - 1, 0) WHERE "id" = ${normalizedPostId} RETURNING "like_count"`,
        );
        return {
          liked: false,
          likeCount: rows[0]?.like_count ?? 0,
        };
      }

      const current = await tx.post.findUnique({
        where: { id: normalizedPostId },
        select: { likeCount: true },
      });

      return {
        liked: false,
        likeCount: current?.likeCount ?? post.likeCount,
      };
    });
  }

  async bookmarkPost(
    authUser: SessionAuthenticatedUser,
    postId: string,
  ): Promise<BookmarkMutationResponse> {
    const normalizedPostId = postId.trim();
    await this.assertPublicEligiblePost(this.prisma, normalizedPostId);

    await this.prisma.postBookmark.createMany({
      data: [{ userId: authUser.id, postId: normalizedPostId }],
      skipDuplicates: true,
    });

    return { bookmarked: true };
  }

  async unbookmarkPost(
    authUser: SessionAuthenticatedUser,
    postId: string,
  ): Promise<BookmarkMutationResponse> {
    const normalizedPostId = postId.trim();
    await this.assertPublicEligiblePost(this.prisma, normalizedPostId);

    await this.prisma.postBookmark.deleteMany({
      where: {
        userId: authUser.id,
        postId: normalizedPostId,
      },
    });

    return { bookmarked: false };
  }

  async getSavedPosts(
    authUser: SessionAuthenticatedUser,
    query: SavedQueryDto,
  ): Promise<PublicFeedResponse> {
    const limit = Math.min(Math.max(query.limit ?? DEFAULT_FEED_LIMIT, 1), MAX_FEED_LIMIT);
    const decodedCursor = query.cursor
      ? decodeTimeIdCursor(query.cursor, 'Invalid saved posts cursor.')
      : null;

    const andConditions: Prisma.PostBookmarkWhereInput[] = [
      { userId: authUser.id },
      { post: { is: PUBLIC_ELIGIBLE_POST_WHERE } },
    ];

    if (decodedCursor) {
      andConditions.push({
        OR: [
          { createdAt: { lt: decodedCursor.createdAt } },
          {
            AND: [{ createdAt: decodedCursor.createdAt }, { postId: { lt: decodedCursor.id } }],
          },
        ],
      });
    }

    const rows = await this.prisma.postBookmark.findMany({
      where: { AND: andConditions },
      orderBy: [{ createdAt: 'desc' }, { postId: 'desc' }],
      take: limit + 1,
      select: {
        createdAt: true,
        postId: true,
        post: {
          select: PUBLIC_FEED_POST_SELECT,
        },
      },
    });

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;

    const postIds = pageRows.map((row) => row.postId);
    const likedPostIds = new Set<string>();
    if (postIds.length > 0) {
      const likes = await this.prisma.postLike.findMany({
        where: {
          userId: authUser.id,
          postId: { in: postIds },
        },
        select: { postId: true },
      });
      for (const like of likes) {
        likedPostIds.add(like.postId);
      }
    }

    const bookmarkedPostIds = new Set(postIds);
    const posts = pageRows.map((row) =>
      toPublicFeedPost(row.post, { likedPostIds, bookmarkedPostIds }),
    );
    const lastRow = pageRows[pageRows.length - 1];

    return {
      posts,
      nextCursor: hasMore && lastRow ? encodeTimeIdCursor(lastRow.createdAt, lastRow.postId) : null,
      hasMore,
    };
  }

  private async assertPublicEligiblePost(
    client: Pick<Prisma.TransactionClient, 'post'> | PrismaService,
    postId: string,
  ): Promise<{ id: string; likeCount: number }> {
    const post = await client.post.findFirst({
      where: {
        AND: [{ id: postId }, PUBLIC_ELIGIBLE_POST_WHERE],
      },
      select: {
        id: true,
        likeCount: true,
      },
    });

    if (!post) {
      throw new NotFoundException('Post not found.');
    }

    return post;
  }
}
