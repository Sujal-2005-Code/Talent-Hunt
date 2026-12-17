import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  OnboardingProgressState,
  ProfileVisibility,
  UserRole,
} from '@prisma/client';
import { AuthRateLimitService } from '../dist/auth/auth-rate-limit.service.js';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { CommentsController } from '../dist/comments/comments.controller.js';
import { CommentsService } from '../dist/comments/comments.service.js';
import { CreateCommentDto } from '../dist/comments/dto/create-comment.dto.js';
import { UpdateCommentDto } from '../dist/comments/dto/update-comment.dto.js';
import { resolvePermissionsForRoles } from '../dist/rbac/rbac.catalog.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function createCommentsMemoryHarness() {
  let seq = 1;
  const users = new Map([
    [
      'u_author',
      {
        id: 'u_author',
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        roles: [UserRole.TALENT],
        permissions: resolvePermissionsForRoles([UserRole.TALENT]),
        userProfile: {
          displayName: 'Aria Vocal',
          username: 'ariavocal',
          avatarUrl: null,
          visibility: ProfileVisibility.PUBLIC,
          commonStatus: OnboardingProgressState.COMPLETED,
        },
        talentProfile: { onboardingStatus: OnboardingProgressState.COMPLETED },
      },
    ],
    [
      'u_commenter',
      {
        id: 'u_commenter',
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        roles: [UserRole.RECRUITER],
        permissions: resolvePermissionsForRoles([UserRole.RECRUITER]),
        userProfile: {
          displayName: 'Rhea Scout',
          username: 'rheascout',
          avatarUrl: null,
          visibility: ProfileVisibility.PUBLIC,
          commonStatus: OnboardingProgressState.COMPLETED,
        },
        talentProfile: null,
      },
    ],
    [
      'u_other',
      {
        id: 'u_other',
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        roles: [UserRole.TALENT],
        permissions: resolvePermissionsForRoles([UserRole.TALENT]),
        userProfile: {
          displayName: 'Kai Motion',
          username: 'kaimotion',
          avatarUrl: null,
          visibility: ProfileVisibility.PRIVATE,
          commonStatus: OnboardingProgressState.COMPLETED,
        },
        talentProfile: { onboardingStatus: OnboardingProgressState.COMPLETED },
      },
    ],
    [
      'u_mod',
      {
        id: 'u_mod',
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        roles: [UserRole.MODERATOR],
        permissions: resolvePermissionsForRoles([UserRole.MODERATOR]),
        userProfile: {
          displayName: 'Mod Staff',
          username: null,
          avatarUrl: null,
          visibility: ProfileVisibility.PRIVATE,
          commonStatus: OnboardingProgressState.NOT_STARTED,
        },
        talentProfile: null,
      },
    ],
  ]);

  const posts = new Map([
    [
      'post_pub',
      {
        id: 'post_pub',
        authorId: 'u_author',
        visibility: ProfileVisibility.PUBLIC,
        deletedAt: null,
        commentCount: 0,
        mediaAttachments: [
          {
            mediaAsset: {
              status: MediaProcessingStatus.READY,
              secureUrl: 'https://cdn.example/1.jpg',
            },
          },
        ],
      },
    ],
    [
      'post_private',
      {
        id: 'post_private',
        authorId: 'u_author',
        visibility: ProfileVisibility.PRIVATE,
        deletedAt: null,
        commentCount: 0,
        mediaAttachments: [
          {
            mediaAsset: {
              status: MediaProcessingStatus.READY,
              secureUrl: 'https://cdn.example/1.jpg',
            },
          },
        ],
      },
    ],
    [
      'post_deleted',
      {
        id: 'post_deleted',
        authorId: 'u_author',
        visibility: ProfileVisibility.PUBLIC,
        deletedAt: new Date('2026-12-17T01:00:00.000Z'),
        commentCount: 0,
        mediaAttachments: [
          {
            mediaAsset: {
              status: MediaProcessingStatus.READY,
              secureUrl: 'https://cdn.example/1.jpg',
            },
          },
        ],
      },
    ],
  ]);

  const comments = new Map();

  const isPostPublicEligible = (post) => {
    const author = users.get(post.authorId);
    return (
      post.deletedAt === null &&
      post.visibility === ProfileVisibility.PUBLIC &&
      Boolean(author) &&
      author.status === AccountStatus.ACTIVE &&
      author.emailVerified &&
      author.roles.includes(UserRole.TALENT) &&
      author.userProfile.visibility === ProfileVisibility.PUBLIC &&
      author.userProfile.commonStatus === OnboardingProgressState.COMPLETED &&
      author.talentProfile?.onboardingStatus === OnboardingProgressState.COMPLETED &&
      post.mediaAttachments.some(
        (att) => att.mediaAsset.status === MediaProcessingStatus.READY && att.mediaAsset.secureUrl,
      )
    );
  };

  const hydrateComment = (row) => {
    const author = users.get(row.authorId);
    const post = posts.get(row.postId);
    return {
      ...row,
      post: { authorId: post.authorId },
      author: {
        status: author.status,
        emailVerified: author.emailVerified,
        userRoles: author.roles.map((name) => ({ role: { name } })),
        userProfile: author.userProfile,
        talentProfile: author.talentProfile,
      },
    };
  };

  const prisma = {
    $transaction: async (fn) => fn(prisma),
    post: {
      findFirst: async ({ where }) => {
        const idCond = where?.AND?.find((c) => typeof c.id === 'string');
        const post = idCond ? posts.get(idCond.id) : null;
        if (!post || !isPostPublicEligible(post)) return null;
        return { id: post.id, authorId: post.authorId, commentCount: post.commentCount };
      },
      findUnique: async ({ where }) => {
        const post = posts.get(where.id);
        return post ? { commentCount: post.commentCount } : null;
      },
      update: async ({ where, data }) => {
        const post = posts.get(where.id);
        if (data.commentCount?.increment) {
          post.commentCount += data.commentCount.increment;
        }
        return { commentCount: post.commentCount };
      },
    },
    $queryRaw: async (sqlObj) => {
      const postId = sqlObj.values[0];
      const post = posts.get(postId);
      post.commentCount = Math.max(post.commentCount - 1, 0);
      return [{ comment_count: post.commentCount }];
    },
    postComment: {
      create: async ({ data }) => {
        const now = new Date(Date.UTC(2026, 11, 17, 7, 0, seq));
        const row = {
          id: `cmt_${seq++}`,
          postId: data.postId,
          authorId: data.authorId,
          content: data.content,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          moderatedByUserId: null,
          moderatedAt: null,
          moderationReason: null,
        };
        comments.set(row.id, row);
        return hydrateComment(row);
      },
      findFirst: async ({ where }) => {
        const row = comments.get(where.id);
        if (!row || row.postId !== where.postId || row.deletedAt !== null) return null;
        return { id: row.id, authorId: row.authorId };
      },
      update: async ({ where, data }) => {
        const row = comments.get(where.id);
        row.content = data.content;
        row.updatedAt = new Date(row.createdAt.getTime() + 5000);
        return hydrateComment(row);
      },
      updateMany: async ({ where, data }) => {
        const row = comments.get(where.id);
        if (!row || row.postId !== where.postId || row.deletedAt !== null) {
          return { count: 0 };
        }
        Object.assign(row, data);
        return { count: 1 };
      },
      findMany: async ({ where, take }) => {
        const andList = where.AND;
        const postCond = andList.find((c) => typeof c.postId === 'string');
        const orCond = andList.find((c) => c.OR);

        let list = Array.from(comments.values()).filter((row) => {
          if (row.postId !== postCond.postId || row.deletedAt !== null) return false;
          const author = users.get(row.authorId);
          if (!author || author.status !== AccountStatus.ACTIVE) return false;
          if (orCond) {
            const ltDate = orCond.OR[0].createdAt.lt;
            const eqDate = orCond.OR[1].AND[0].createdAt;
            const ltId = orCond.OR[1].AND[1].id.lt;
            const match =
              row.createdAt < ltDate ||
              (row.createdAt.getTime() === eqDate.getTime() && row.id < ltId);
            if (!match) return false;
          }
          return true;
        });

        list.sort((a, b) => {
          const t = b.createdAt.getTime() - a.createdAt.getTime();
          if (t !== 0) return t;
          return b.id.localeCompare(a.id);
        });

        return list.slice(0, take).map(hydrateComment);
      },
    },
  };

  const configService = {
    get: () => 5,
  };
  const rateLimitService = new AuthRateLimitService(configService);
  const service = new CommentsService(prisma, rateLimitService);
  const controller = new CommentsController(service);

  return { users, posts, comments, rateLimitService, controller };
}

test('Comments RBAC & DTO validation enforce 401 guest write, 403 missing permission, and trimmed 1-1000 char content', async () => {
  const sessionGuard = new SessionAuthGuard({
    getCookieConfig: () => ({ cookieName: 'th_session' }),
    validateSession: async () => null,
  });

  await assert.rejects(
    () =>
      sessionGuard.canActivate({
        switchToHttp: () => ({
          getRequest: () => ({ headers: {} }),
          getResponse: () => ({ clearCookie: () => {} }),
        }),
      }),
    (err) => err instanceof UnauthorizedException,
  );

  const rbacGuard = new RbacGuard(new Reflector(), new RbacService());
  const method = CommentsController.prototype.createComment;
  assert.throws(
    () =>
      rbacGuard.canActivate({
        getHandler: () => method,
        getClass: () => CommentsController,
        switchToHttp: () => ({
          getRequest: () => ({
            authUser: { id: 'u1', roles: [UserRole.TALENT], permissions: ['profile:read_self'] },
          }),
        }),
      }),
    (err) => err instanceof ForbiddenException,
  );

  await assert.rejects(
    () => pipe.transform({ content: '   ' }, { type: 'body', metatype: CreateCommentDto }),
    (err) => err instanceof BadRequestException,
  );
  await assert.rejects(
    () =>
      pipe.transform({ content: 'a'.repeat(1001) }, { type: 'body', metatype: UpdateCommentDto }),
    (err) => err instanceof BadRequestException,
  );

  const valid = await pipe.transform(
    { content: '  Great performance!  ' },
    { type: 'body', metatype: CreateCommentDto },
  );
  assert.equal(valid.content, 'Great performance!');
});

test('CommentsController supports guest read, create, author-only edit, owner/moderator delete, cursor pagination, and commentCount integrity', async () => {
  const { users, posts, comments, controller } = createCommentsMemoryHarness();
  const author = users.get('u_author');
  const commenter = users.get('u_commenter');
  const other = users.get('u_other');
  const moderator = users.get('u_mod');

  // Private/deleted post returns 404
  await assert.rejects(
    () => controller.listComments('post_private', {}),
    (err) => err instanceof NotFoundException,
  );
  await assert.rejects(
    () => controller.createComment(commenter, 'post_deleted', { content: 'Hi' }),
    (err) => err instanceof NotFoundException,
  );

  // Create 2 comments
  const c1 = await controller.createComment(commenter, 'post_pub', { content: 'First!' });
  const c2 = await controller.createComment(other, 'post_pub', { content: 'Second!' });
  assert.equal(c1.data.commentCount, 1);
  assert.equal(c2.data.commentCount, 2);
  assert.equal(posts.get('post_pub').commentCount, 2);

  // Guest list (newest-first, username null for non-TALENT/private-profile)
  const guestList1 = await controller.listComments('post_pub', { limit: 1 });
  assert.equal(guestList1.data.comments[0].id, c2.data.comment.id);
  assert.equal(guestList1.data.comments[0].author.username, null);
  assert.equal(guestList1.data.comments[0].canEdit, false);
  assert.equal(guestList1.data.hasMore, true);

  const guestList2 = await controller.listComments('post_pub', {
    limit: 1,
    cursor: guestList1.data.nextCursor,
  });
  assert.equal(guestList2.data.comments[0].id, c1.data.comment.id);
  assert.equal(guestList2.data.hasMore, false);

  // Author-only edit
  await assert.rejects(
    () => controller.updateComment(other, 'post_pub', c1.data.comment.id, { content: 'Hijack' }),
    (err) => err instanceof ForbiddenException,
  );
  const edited = await controller.updateComment(commenter, 'post_pub', c1.data.comment.id, {
    content: 'Edited first!',
  });
  assert.equal(edited.data.comment.content, 'Edited first!');
  assert.equal(edited.data.comment.isEdited, true);

  // Unrelated user cannot delete
  await assert.rejects(
    () => controller.deleteComment(other, 'post_pub', c1.data.comment.id),
    (err) => err instanceof ForbiddenException,
  );

  // Moderator deletes c2 with private audit fields
  const modDel = await controller.deleteComment(moderator, 'post_pub', c2.data.comment.id, {
    reason: 'Off-topic spam',
  });
  assert.equal(modDel.data.commentCount, 1);
  const rawC2 = comments.get(c2.data.comment.id);
  assert.equal(rawC2.moderatedByUserId, moderator.id);
  assert.equal(rawC2.moderationReason, 'Off-topic spam');

  // Post owner deletes c1
  const ownerDel = await controller.deleteComment(author, 'post_pub', c1.data.comment.id);
  assert.equal(ownerDel.data.commentCount, 0);

  // Deleted comment is excluded and cannot be deleted again
  const afterDel = await controller.listComments('post_pub', {});
  assert.equal(afterDel.data.comments.length, 0);
  await assert.rejects(
    () => controller.deleteComment(author, 'post_pub', c1.data.comment.id),
    (err) => err instanceof NotFoundException,
  );
});

test('CommentsService enforces per-user rate limit (429)', async () => {
  const { users, controller } = createCommentsMemoryHarness();
  const commenter = users.get('u_commenter');

  for (let i = 0; i < 15; i++) {
    await controller.createComment(commenter, 'post_pub', { content: `Comment ${i}` });
  }

  await assert.rejects(
    () => controller.createComment(commenter, 'post_pub', { content: 'Too fast' }),
    (err) => err instanceof HttpException && err.getStatus() === HttpStatus.TOO_MANY_REQUESTS,
  );
});
