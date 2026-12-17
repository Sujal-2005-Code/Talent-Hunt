import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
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
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { EngagementController } from '../dist/engagement/engagement.controller.js';
import { EngagementService } from '../dist/engagement/engagement.service.js';
import { FeedController } from '../dist/feed/feed.controller.js';
import { FeedService } from '../dist/feed/feed.service.js';
import { resolvePermissionsForRoles } from '../dist/rbac/rbac.catalog.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

function createEngagementMemoryHarness() {
  const category = {
    id: 'cat_singing',
    slug: 'singing',
    name: 'Singing',
    isActive: true,
    sortOrder: 1,
  };

  const authorProfile = {
    displayName: 'Aria Vocal',
    username: 'ariavocal',
    avatarUrl: null,
    visibility: ProfileVisibility.PUBLIC,
    commonStatus: OnboardingProgressState.COMPLETED,
  };

  const authorTalent = {
    onboardingStatus: OnboardingProgressState.COMPLETED,
    primaryCategory: category,
  };

  const readyMedia = {
    id: 'pm_1',
    sortOrder: 0,
    mediaAsset: {
      resourceType: MediaResourceType.IMAGE,
      category: MediaCategory.PORTFOLIO_PHOTO,
      secureUrl: 'https://cdn.example/aria-1.jpg',
      thumbnailUrl: 'https://cdn.example/aria-1-thumb.jpg',
      mimeType: 'image/jpeg',
      format: 'jpg',
      width: 1200,
      height: 800,
      durationSec: null,
      status: MediaProcessingStatus.READY,
    },
  };

  const posts = new Map([
    [
      'post_pub_1',
      {
        id: 'post_pub_1',
        authorId: 'u_author',
        caption: 'Public post 1',
        visibility: ProfileVisibility.PUBLIC,
        deletedAt: null,
        likeCount: 0,
        commentCount: 0,
        createdAt: new Date('2026-12-17T04:00:00.000Z'),
        category,
        author: {
          status: AccountStatus.ACTIVE,
          emailVerified: true,
          roles: [UserRole.TALENT],
          userProfile: authorProfile,
          talentProfile: authorTalent,
        },
        mediaAttachments: [readyMedia],
      },
    ],
    [
      'post_pub_2',
      {
        id: 'post_pub_2',
        authorId: 'u_author',
        caption: 'Public post 2',
        visibility: ProfileVisibility.PUBLIC,
        deletedAt: null,
        likeCount: 0,
        commentCount: 0,
        createdAt: new Date('2026-12-17T03:00:00.000Z'),
        category,
        author: {
          status: AccountStatus.ACTIVE,
          emailVerified: true,
          roles: [UserRole.TALENT],
          userProfile: authorProfile,
          talentProfile: authorTalent,
        },
        mediaAttachments: [readyMedia],
      },
    ],
    [
      'post_private_owned',
      {
        id: 'post_private_owned',
        authorId: 'u_author',
        caption: 'Private post owned by author',
        visibility: ProfileVisibility.PRIVATE,
        deletedAt: null,
        likeCount: 0,
        commentCount: 0,
        createdAt: new Date('2026-12-17T05:00:00.000Z'),
        category,
        author: {
          status: AccountStatus.ACTIVE,
          emailVerified: true,
          roles: [UserRole.TALENT],
          userProfile: authorProfile,
          talentProfile: authorTalent,
        },
        mediaAttachments: [readyMedia],
      },
    ],
    [
      'post_deleted',
      {
        id: 'post_deleted',
        authorId: 'u_author',
        caption: 'Deleted post',
        visibility: ProfileVisibility.PUBLIC,
        deletedAt: new Date('2026-12-17T05:10:00.000Z'),
        likeCount: 0,
        commentCount: 0,
        createdAt: new Date('2026-12-17T05:00:00.000Z'),
        category,
        author: {
          status: AccountStatus.ACTIVE,
          emailVerified: true,
          roles: [UserRole.TALENT],
          userProfile: authorProfile,
          talentProfile: authorTalent,
        },
        mediaAttachments: [readyMedia],
      },
    ],
  ]);

  const likes = new Map(); // key: `${postId}:${userId}`
  const bookmarks = new Map(); // key: `${userId}:${postId}`
  let bookmarkSeq = 1;

  const isPostPublicEligible = (post) =>
    post.deletedAt === null &&
    post.visibility === ProfileVisibility.PUBLIC &&
    post.author.status === AccountStatus.ACTIVE &&
    post.author.emailVerified === true &&
    post.author.roles.includes(UserRole.TALENT) &&
    post.author.userProfile.visibility === ProfileVisibility.PUBLIC &&
    post.author.userProfile.commonStatus === OnboardingProgressState.COMPLETED &&
    post.author.talentProfile.onboardingStatus === OnboardingProgressState.COMPLETED &&
    post.mediaAttachments.some(
      (att) => att.mediaAsset.status === MediaProcessingStatus.READY && att.mediaAsset.secureUrl,
    );

  const prisma = {
    $transaction: async (fn) => fn(prisma),
    post: {
      findFirst: async ({ where }) => {
        const idCond = where?.AND?.find((c) => typeof c.id === 'string');
        const post = idCond ? posts.get(idCond.id) : null;
        if (!post || !isPostPublicEligible(post)) return null;
        return { id: post.id, likeCount: post.likeCount };
      },
      findUnique: async ({ where }) => {
        const post = posts.get(where.id);
        return post ? { likeCount: post.likeCount } : null;
      },
      update: async ({ where, data }) => {
        const post = posts.get(where.id);
        if (!post) throw new Error('Missing post');
        if (data.likeCount?.increment) {
          post.likeCount += data.likeCount.increment;
        }
        return { likeCount: post.likeCount };
      },
      findMany: async ({ take }) =>
        Array.from(posts.values())
          .filter(isPostPublicEligible)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, take),
    },
    $queryRaw: async (sqlObj) => {
      const postId = sqlObj.values[0];
      const post = posts.get(postId);
      if (!post) return [];
      post.likeCount = Math.max(post.likeCount - 1, 0);
      return [{ like_count: post.likeCount }];
    },
    postLike: {
      createMany: async ({ data }) => {
        let count = 0;
        for (const row of data) {
          const key = `${row.postId}:${row.userId}`;
          if (!likes.has(key)) {
            likes.set(key, { ...row, createdAt: new Date() });
            count += 1;
          }
        }
        return { count };
      },
      deleteMany: async ({ where }) => {
        const key = `${where.postId}:${where.userId}`;
        const existed = likes.delete(key);
        return { count: existed ? 1 : 0 };
      },
      findMany: async ({ where }) => {
        const allowed = new Set(where.postId.in);
        return Array.from(likes.values())
          .filter((l) => l.userId === where.userId && allowed.has(l.postId))
          .map((l) => ({ postId: l.postId }));
      },
    },
    postBookmark: {
      createMany: async ({ data }) => {
        let count = 0;
        for (const row of data) {
          const key = `${row.userId}:${row.postId}`;
          if (!bookmarks.has(key)) {
            bookmarks.set(key, {
              ...row,
              createdAt: new Date(Date.UTC(2026, 11, 17, 6, 0, bookmarkSeq++)),
            });
            count += 1;
          }
        }
        return { count };
      },
      deleteMany: async ({ where }) => {
        const key = `${where.userId}:${where.postId}`;
        const existed = bookmarks.delete(key);
        return { count: existed ? 1 : 0 };
      },
      findMany: async ({ where, take }) => {
        if (where?.postId?.in) {
          const allowed = new Set(where.postId.in);
          return Array.from(bookmarks.values())
            .filter((b) => b.userId === where.userId && allowed.has(b.postId))
            .map((b) => ({ postId: b.postId }));
        }
        const andList = where?.AND ?? [];
        const userCond = andList.find((c) => typeof c.userId === 'string');
        const orCond = andList.find((c) => c.OR);

        let items = Array.from(bookmarks.values()).filter((b) => {
          if (userCond && b.userId !== userCond.userId) return false;
          const post = posts.get(b.postId);
          if (!post || !isPostPublicEligible(post)) return false;
          if (orCond) {
            const ltDate = orCond.OR[0].createdAt.lt;
            const eqDate = orCond.OR[1].AND[0].createdAt;
            const ltPostId = orCond.OR[1].AND[1].postId.lt;
            const match =
              b.createdAt < ltDate ||
              (b.createdAt.getTime() === eqDate.getTime() && b.postId < ltPostId);
            if (!match) return false;
          }
          return true;
        });

        items.sort((a, b) => {
          const t = b.createdAt.getTime() - a.createdAt.getTime();
          if (t !== 0) return t;
          return b.postId.localeCompare(a.postId);
        });

        return items.slice(0, take).map((b) => ({
          createdAt: b.createdAt,
          postId: b.postId,
          post: posts.get(b.postId),
        }));
      },
    },
  };

  const engagementService = new EngagementService(prisma);
  const engagementController = new EngagementController(engagementService);
  const feedService = new FeedService(prisma);

  const sessions = new Map([['valid_recruiter_token', { id: 'u_recruiter' }]]);
  const sessionService = {
    getCookieConfig: () => ({ cookieName: 'th_session' }),
    validateSession: async (token) => {
      if (token === 'throw_error') throw new Error('Expired');
      return sessions.get(token) ?? null;
    },
  };
  const feedController = new FeedController(feedService, sessionService);

  return { posts, engagementController, feedController };
}

test('Engagement RBAC enforces 401 guest, 403 missing content:engage, and grants access to all 6 roles', async () => {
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
  const method = EngagementController.prototype.likePost;
  const ctxForUser = (user) => ({
    getHandler: () => method,
    getClass: () => EngagementController,
    switchToHttp: () => ({ getRequest: () => ({ authUser: user }) }),
  });

  assert.throws(
    () =>
      rbacGuard.canActivate(
        ctxForUser({
          id: 'u1',
          roles: [UserRole.TALENT],
          permissions: ['profile:read_self'],
        }),
      ),
    (err) => err instanceof ForbiddenException,
  );

  for (const role of [
    UserRole.TALENT,
    UserRole.RECRUITER,
    UserRole.JUDGE,
    UserRole.MODERATOR,
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
  ]) {
    const permissions = resolvePermissionsForRoles([role]);
    assert.ok(permissions.includes('content:engage'), `${role} must include content:engage`);
    assert.equal(rbacGuard.canActivate(ctxForUser({ id: 'u1', roles: [role], permissions })), true);
  }
});

test('EngagementService enforces post eligibility, idempotent like/unlike floor protection, and private saved pagination', async () => {
  const { posts, engagementController } = createEngagementMemoryHarness();
  const recruiterUser = { id: 'u_recruiter' };
  const authorUser = { id: 'u_author' };

  // Private (even owned) and soft-deleted posts must return 404
  await assert.rejects(
    () => engagementController.likePost(authorUser, 'post_private_owned'),
    (err) => err instanceof NotFoundException,
  );
  await assert.rejects(
    () => engagementController.bookmarkPost(recruiterUser, 'post_deleted'),
    (err) => err instanceof NotFoundException,
  );

  // Idempotent like + unlike
  const like1 = await engagementController.likePost(recruiterUser, 'post_pub_1');
  const like2 = await engagementController.likePost(recruiterUser, 'post_pub_1');
  assert.deepEqual(like1.data, { liked: true, likeCount: 1 });
  assert.deepEqual(like2.data, { liked: true, likeCount: 1 });

  const unlike1 = await engagementController.unlikePost(recruiterUser, 'post_pub_1');
  const unlike2 = await engagementController.unlikePost(recruiterUser, 'post_pub_1');
  assert.deepEqual(unlike1.data, { liked: false, likeCount: 0 });
  assert.deepEqual(unlike2.data, { liked: false, likeCount: 0 });

  // Bookmarks + cursor pagination + isolation
  await engagementController.bookmarkPost(recruiterUser, 'post_pub_2');
  await engagementController.bookmarkPost(recruiterUser, 'post_pub_2');
  await engagementController.bookmarkPost(recruiterUser, 'post_pub_1');

  const savedPage1 = await engagementController.getSavedPosts(recruiterUser, { limit: 1 });
  assert.deepEqual(
    savedPage1.data.posts.map((p) => p.id),
    ['post_pub_1'],
  );
  assert.equal(savedPage1.data.hasMore, true);

  const savedPage2 = await engagementController.getSavedPosts(recruiterUser, {
    limit: 1,
    cursor: savedPage1.data.nextCursor,
  });
  assert.deepEqual(
    savedPage2.data.posts.map((p) => p.id),
    ['post_pub_2'],
  );
  assert.equal(savedPage2.data.hasMore, false);

  // Another user sees empty saved list
  const otherSaved = await engagementController.getSavedPosts(authorUser, {});
  assert.equal(otherSaved.data.posts.length, 0);

  // Malformed saved cursor returns 400
  await assert.rejects(
    () => engagementController.getSavedPosts(recruiterUser, { cursor: 'bad' }),
    (err) => err instanceof BadRequestException,
  );

  // If a saved post becomes private, it disappears from saved posts
  posts.get('post_pub_2').visibility = ProfileVisibility.PRIVATE;
  const afterPrivate = await engagementController.getSavedPosts(recruiterUser, {});
  assert.deepEqual(
    afterPrivate.data.posts.map((p) => p.id),
    ['post_pub_1'],
  );
});

test('FeedController attaches viewerHasLiked & viewerHasBookmarked safely for valid sessions and defaults to false for guests/expired sessions', async () => {
  const { engagementController, feedController } = createEngagementMemoryHarness();
  const recruiterUser = { id: 'u_recruiter' };

  await engagementController.likePost(recruiterUser, 'post_pub_1');
  await engagementController.bookmarkPost(recruiterUser, 'post_pub_2');

  // Guest
  const guestFeed = await feedController.getFeed({}, { headers: {} });
  assert.equal(guestFeed.data.posts[0].viewerHasLiked, false);
  assert.equal(guestFeed.data.posts[0].viewerHasBookmarked, false);

  // Expired/throwing session does not break feed
  const expiredFeed = await feedController.getFeed(
    {},
    { headers: { cookie: 'th_session=throw_error' } },
  );
  assert.equal(expiredFeed.data.posts.length, 2);
  assert.equal(expiredFeed.data.posts[0].viewerHasLiked, false);

  // Valid authenticated session
  const authFeed = await feedController.getFeed(
    {},
    { headers: { cookie: 'th_session=valid_recruiter_token' } },
  );
  const p1 = authFeed.data.posts.find((p) => p.id === 'post_pub_1');
  const p2 = authFeed.data.posts.find((p) => p.id === 'post_pub_2');
  assert.equal(p1.viewerHasLiked, true);
  assert.equal(p1.viewerHasBookmarked, false);
  assert.equal(p2.viewerHasLiked, false);
  assert.equal(p2.viewerHasBookmarked, true);

  // Must never leak liker/bookmarker user IDs
  assert.equal(JSON.stringify(authFeed).includes('u_recruiter'), false);
});
