import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { DEFAULT_FEED_LIMIT, MAX_FEED_LIMIT, type FeedQueryDto } from './dto/feed-query.dto';
import {
  decodeTimeIdCursor,
  encodeTimeIdCursor,
  PUBLIC_ELIGIBLE_POST_WHERE,
  PUBLIC_FEED_POST_SELECT,
  toPublicFeedPost,
  type PublicFeedResponse,
} from './feed-post.utils';

export interface PublicFeedCategoryItem {
  slug: string;
  name: string;
  description: string | null;
}

export type {
  PublicFeedCreator,
  PublicFeedMediaItem,
  PublicFeedPost,
  PublicFeedResponse,
} from './feed-post.utils';

@Injectable()
export class FeedService {
  constructor(private readonly prisma: PrismaService) {}

  async getActiveCategories(): Promise<{ categories: PublicFeedCategoryItem[] }> {
    const categories = await this.prisma.talentCategory.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        slug: true,
        name: true,
        description: true,
      },
    });

    return { categories };
  }

  async getDiscoverFeed(
    query: FeedQueryDto,
    viewerUserId?: string | null,
  ): Promise<PublicFeedResponse> {
    const tab = query.tab ?? 'discover';
    if (tab === 'following' && !viewerUserId) {
      throw new UnauthorizedException('Sign in to view your Following feed.');
    }

    const limit = Math.min(Math.max(query.limit ?? DEFAULT_FEED_LIMIT, 1), MAX_FEED_LIMIT);
    const categorySlug = query.category?.trim().toLowerCase() || undefined;
    const decodedCursor = query.cursor
      ? decodeTimeIdCursor(query.cursor, 'Invalid feed cursor.')
      : null;

    const andConditions: Prisma.PostWhereInput[] = [PUBLIC_ELIGIBLE_POST_WHERE];

    if (tab === 'following' && viewerUserId) {
      andConditions.push({
        author: {
          is: {
            followers: {
              some: {
                followerId: viewerUserId,
              },
            },
          },
        },
      });
    }

    if (categorySlug) {
      andConditions.push({
        category: {
          is: {
            slug: categorySlug,
            isActive: true,
          },
        },
      });
    }

    if (decodedCursor) {
      andConditions.push({
        OR: [
          { createdAt: { lt: decodedCursor.createdAt } },
          {
            AND: [{ createdAt: decodedCursor.createdAt }, { id: { lt: decodedCursor.id } }],
          },
        ],
      });
    }

    const rows = await this.prisma.post.findMany({
      where: { AND: andConditions },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: PUBLIC_FEED_POST_SELECT,
    });

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;

    let viewerState:
      { likedPostIds: ReadonlySet<string>; bookmarkedPostIds: ReadonlySet<string> } | undefined;

    if (viewerUserId && pageRows.length > 0) {
      const postIds = pageRows.map((row) => row.id);
      const [likes, bookmarks] = await Promise.all([
        this.prisma.postLike.findMany({
          where: {
            userId: viewerUserId,
            postId: { in: postIds },
          },
          select: { postId: true },
        }),
        this.prisma.postBookmark.findMany({
          where: {
            userId: viewerUserId,
            postId: { in: postIds },
          },
          select: { postId: true },
        }),
      ]);

      viewerState = {
        likedPostIds: new Set(likes.map((item) => item.postId)),
        bookmarkedPostIds: new Set(bookmarks.map((item) => item.postId)),
      };
    }

    const posts = pageRows.map((row) => toPublicFeedPost(row, viewerState));
    const lastRow = pageRows[pageRows.length - 1];

    return {
      posts,
      nextCursor: hasMore && lastRow ? encodeTimeIdCursor(lastRow.createdAt, lastRow.id) : null,
      hasMore,
    };
  }
}
