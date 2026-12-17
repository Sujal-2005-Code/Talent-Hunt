import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  AccountStatus,
  OnboardingProgressState,
  Prisma,
  ProfileVisibility,
  UserRole,
} from '@prisma/client';
import { AuthRateLimitService } from '../auth/auth-rate-limit.service';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { DEFAULT_FEED_LIMIT, MAX_FEED_LIMIT } from '../feed/dto/feed-query.dto';
import {
  decodeTimeIdCursor,
  encodeTimeIdCursor,
  PUBLIC_ELIGIBLE_POST_WHERE,
} from '../feed/feed-post.utils';
import { PrismaService } from '../prisma/prisma.service';
import type { CommentsQueryDto } from './dto/comments-query.dto';
import type { CreateCommentDto } from './dto/create-comment.dto';
import type { DeleteCommentDto } from './dto/delete-comment.dto';
import type { UpdateCommentDto } from './dto/update-comment.dto';

export interface PublicPostCommentAuthor {
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
}

export interface PublicPostComment {
  id: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  isEdited: boolean;
  canEdit: boolean;
  canDelete: boolean;
  author: PublicPostCommentAuthor;
}

export interface PublicPostCommentsResponse {
  comments: PublicPostComment[];
  nextCursor: string | null;
  hasMore: boolean;
}

const COMMENT_SELECT = {
  id: true,
  postId: true,
  authorId: true,
  content: true,
  createdAt: true,
  updatedAt: true,
  post: {
    select: {
      authorId: true,
    },
  },
  author: {
    select: {
      status: true,
      emailVerified: true,
      userRoles: {
        select: {
          role: {
            select: {
              name: true,
            },
          },
        },
      },
      userProfile: {
        select: {
          displayName: true,
          username: true,
          avatarUrl: true,
          visibility: true,
          commonStatus: true,
        },
      },
      talentProfile: {
        select: {
          onboardingStatus: true,
        },
      },
    },
  },
} satisfies Prisma.PostCommentSelect;

type CommentRow = Prisma.PostCommentGetPayload<{
  select: typeof COMMENT_SELECT;
}>;

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimitService: AuthRateLimitService,
  ) {}

  async listPostComments(
    postId: string,
    query: CommentsQueryDto,
    viewerUser?: SessionAuthenticatedUser | null,
  ): Promise<PublicPostCommentsResponse> {
    const normalizedPostId = postId.trim();
    await this.assertPublicEligiblePost(this.prisma, normalizedPostId);

    const limit = Math.min(Math.max(query.limit ?? DEFAULT_FEED_LIMIT, 1), MAX_FEED_LIMIT);
    const decodedCursor = query.cursor
      ? decodeTimeIdCursor(query.cursor, 'Invalid comments cursor.')
      : null;

    const andConditions: Prisma.PostCommentWhereInput[] = [
      { postId: normalizedPostId },
      { deletedAt: null },
      {
        author: {
          is: {
            status: AccountStatus.ACTIVE,
          },
        },
      },
    ];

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

    const rows = await this.prisma.postComment.findMany({
      where: { AND: andConditions },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: COMMENT_SELECT,
    });

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const comments = pageRows.map((row) => this.toPublicComment(row, viewerUser));
    const lastRow = pageRows[pageRows.length - 1];

    return {
      comments,
      nextCursor: hasMore && lastRow ? encodeTimeIdCursor(lastRow.createdAt, lastRow.id) : null,
      hasMore,
    };
  }

  async createComment(
    authUser: SessionAuthenticatedUser,
    postId: string,
    dto: CreateCommentDto,
    clientIp?: string,
  ): Promise<{ comment: PublicPostComment; commentCount: number }> {
    const normalizedPostId = postId.trim();
    this.rateLimitService.enforceUserActionLimit('create_comment', authUser.id, 15, 60, clientIp);

    return this.prisma.$transaction(async (tx) => {
      await this.assertPublicEligiblePost(tx, normalizedPostId);

      const created = await tx.postComment.create({
        data: {
          postId: normalizedPostId,
          authorId: authUser.id,
          content: dto.content,
        },
        select: COMMENT_SELECT,
      });

      const updatedPost = await tx.post.update({
        where: { id: normalizedPostId },
        data: { commentCount: { increment: 1 } },
        select: { commentCount: true },
      });

      return {
        comment: this.toPublicComment(created, authUser),
        commentCount: updatedPost.commentCount,
      };
    });
  }

  async updateComment(
    authUser: SessionAuthenticatedUser,
    postId: string,
    commentId: string,
    dto: UpdateCommentDto,
  ): Promise<{ comment: PublicPostComment }> {
    const normalizedPostId = postId.trim();
    const normalizedCommentId = commentId.trim();

    await this.assertPublicEligiblePost(this.prisma, normalizedPostId);

    const existing = await this.prisma.postComment.findFirst({
      where: {
        id: normalizedCommentId,
        postId: normalizedPostId,
        deletedAt: null,
      },
      select: {
        id: true,
        authorId: true,
      },
    });

    if (!existing) {
      throw new NotFoundException('Comment not found.');
    }

    if (existing.authorId !== authUser.id) {
      throw new ForbiddenException('You can only edit your own comments.');
    }

    const updated = await this.prisma.postComment.update({
      where: { id: normalizedCommentId },
      data: { content: dto.content },
      select: COMMENT_SELECT,
    });

    return {
      comment: this.toPublicComment(updated, authUser),
    };
  }

  async deleteComment(
    authUser: SessionAuthenticatedUser,
    postId: string,
    commentId: string,
    dto?: DeleteCommentDto,
  ): Promise<{ deleted: true; commentId: string; commentCount: number }> {
    const normalizedPostId = postId.trim();
    const normalizedCommentId = commentId.trim();

    return this.prisma.$transaction(async (tx) => {
      const post = await this.assertPublicEligiblePost(tx, normalizedPostId);

      const existing = await tx.postComment.findFirst({
        where: {
          id: normalizedCommentId,
          postId: normalizedPostId,
          deletedAt: null,
        },
        select: {
          id: true,
          authorId: true,
        },
      });

      if (!existing) {
        throw new NotFoundException('Comment not found.');
      }

      const isCommentAuthor = existing.authorId === authUser.id;
      const isPostOwner = post.authorId === authUser.id;
      const isModerator = authUser.permissions.includes('moderation:moderate_content');

      if (!isCommentAuthor && !isPostOwner && !isModerator) {
        throw new ForbiddenException('You are not authorized to delete this comment.');
      }

      const now = new Date();
      const updated = await tx.postComment.updateMany({
        where: {
          id: normalizedCommentId,
          postId: normalizedPostId,
          deletedAt: null,
        },
        data: {
          deletedAt: now,
          ...(isModerator && !isCommentAuthor && !isPostOwner
            ? {
                moderatedByUserId: authUser.id,
                moderatedAt: now,
                moderationReason: dto?.reason || 'Moderated by staff',
              }
            : {}),
        },
      });

      if (updated.count === 1) {
        const rows = await tx.$queryRaw<Array<{ comment_count: number }>>(
          Prisma.sql`UPDATE "posts" SET "comment_count" = GREATEST("comment_count" - 1, 0) WHERE "id" = ${normalizedPostId} RETURNING "comment_count"`,
        );
        return {
          deleted: true,
          commentId: normalizedCommentId,
          commentCount: rows[0]?.comment_count ?? 0,
        };
      }

      const currentPost = await tx.post.findUnique({
        where: { id: normalizedPostId },
        select: { commentCount: true },
      });

      return {
        deleted: true,
        commentId: normalizedCommentId,
        commentCount: currentPost?.commentCount ?? post.commentCount,
      };
    });
  }

  private async assertPublicEligiblePost(
    client: Pick<Prisma.TransactionClient, 'post'> | PrismaService,
    postId: string,
  ): Promise<{ id: string; authorId: string; commentCount: number }> {
    const post = await client.post.findFirst({
      where: {
        AND: [{ id: postId }, PUBLIC_ELIGIBLE_POST_WHERE],
      },
      select: {
        id: true,
        authorId: true,
        commentCount: true,
      },
    });

    if (!post) {
      throw new NotFoundException('Post not found.');
    }

    return post;
  }

  private toPublicComment(
    row: CommentRow,
    viewerUser?: SessionAuthenticatedUser | null,
  ): PublicPostComment {
    const profile = row.author.userProfile;
    const isPublicTalentProfile =
      row.author.status === AccountStatus.ACTIVE &&
      row.author.emailVerified &&
      row.author.userRoles.some((ur) => ur.role.name === UserRole.TALENT) &&
      profile?.visibility === ProfileVisibility.PUBLIC &&
      profile.commonStatus === OnboardingProgressState.COMPLETED &&
      row.author.talentProfile?.onboardingStatus === OnboardingProgressState.COMPLETED &&
      Boolean(profile.username);

    const canEdit = Boolean(viewerUser && row.authorId === viewerUser.id);
    const canDelete = Boolean(
      viewerUser &&
      (row.authorId === viewerUser.id ||
        row.post.authorId === viewerUser.id ||
        viewerUser.permissions.includes('moderation:moderate_content')),
    );

    return {
      id: row.id,
      content: row.content,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      isEdited: row.updatedAt.getTime() - row.createdAt.getTime() > 1000,
      canEdit,
      canDelete,
      author: {
        displayName: profile?.displayName ?? 'Talent Hunt Member',
        username: isPublicTalentProfile ? (profile?.username ?? null) : null,
        avatarUrl: profile?.avatarUrl ?? null,
      },
    };
  }
}
