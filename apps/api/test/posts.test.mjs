import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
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
  ProfileVisibility,
  UserRole,
} from '@prisma/client';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { MediaService } from '../dist/media/media.service.js';
import { CreatePostDto } from '../dist/posts/dto/create-post.dto.js';
import { UpdatePostDto } from '../dist/posts/dto/update-post.dto.js';
import { PostsController } from '../dist/posts/posts.controller.js';
import { PostsService } from '../dist/posts/posts.service.js';
import { resolvePermissionsForRoles } from '../dist/rbac/rbac.catalog.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function createPostsMemoryHarness() {
  let seq = 1;
  const deletedRemoteAssets = [];

  const categories = new Map([
    ['cat_singing', { id: 'cat_singing', slug: 'singing', name: 'Singing', isActive: true }],
    ['cat_inactive', { id: 'cat_inactive', slug: 'old', name: 'Old', isActive: false }],
  ]);

  const userProfiles = new Map([
    [
      'user_talent_a',
      {
        userId: 'user_talent_a',
        avatarAssetId: 'asset_shared_avatar',
        coverAssetId: null,
      },
    ],
  ]);

  const portfolioItems = new Set(['asset_shared_portfolio']);
  const achievementAssets = new Set(['asset_shared_achievement']);

  const mediaAssets = new Map([
    [
      'asset_photo_1',
      {
        id: 'asset_photo_1',
        ownerId: 'user_talent_a',
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.GENERAL_TALENT,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/posts/user_talent_a/photo1',
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/post-photo1.jpg',
        thumbnailUrl:
          'https://res.cloudinary.com/demo/image/upload/c_thumb,w_400/v1/post-photo1.jpg',
        mimeType: 'image/jpeg',
        format: 'jpg',
        sizeBytes: 150000,
        width: 1200,
        height: 900,
        durationSec: null,
        status: MediaProcessingStatus.READY,
        deletedAt: null,
      },
    ],
    [
      'asset_video_2',
      {
        id: 'asset_video_2',
        ownerId: 'user_talent_a',
        resourceType: MediaResourceType.VIDEO,
        category: MediaCategory.PORTFOLIO_VIDEO,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/posts/user_talent_a/video2',
        secureUrl: 'https://res.cloudinary.com/demo/video/upload/v1/post-video2.mp4',
        thumbnailUrl: 'https://res.cloudinary.com/demo/video/upload/so_0/v1/post-video2.jpg',
        mimeType: 'video/mp4',
        format: 'mp4',
        sizeBytes: 920000,
        width: 1280,
        height: 720,
        durationSec: 16,
        status: MediaProcessingStatus.READY,
        deletedAt: null,
      },
    ],
    [
      'asset_shared_avatar',
      {
        id: 'asset_shared_avatar',
        ownerId: 'user_talent_a',
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.PROFILE_AVATAR,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/avatars/user_talent_a/avatar',
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/avatar.jpg',
        thumbnailUrl: null,
        mimeType: 'image/jpeg',
        format: 'jpg',
        sizeBytes: 85000,
        width: 500,
        height: 500,
        durationSec: null,
        status: MediaProcessingStatus.READY,
        deletedAt: null,
      },
    ],
    [
      'asset_shared_portfolio',
      {
        id: 'asset_shared_portfolio',
        ownerId: 'user_talent_a',
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.PORTFOLIO_PHOTO,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/portfolio/user_talent_a/p1',
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/p1.jpg',
        thumbnailUrl: null,
        mimeType: 'image/jpeg',
        format: 'jpg',
        sizeBytes: 120000,
        width: 1000,
        height: 800,
        durationSec: null,
        status: MediaProcessingStatus.READY,
        deletedAt: null,
      },
    ],
    [
      'asset_shared_achievement',
      {
        id: 'asset_shared_achievement',
        ownerId: 'user_talent_a',
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.GENERAL_TALENT,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/ach/user_talent_a/a1',
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/a1.jpg',
        thumbnailUrl: null,
        mimeType: 'image/jpeg',
        format: 'jpg',
        sizeBytes: 110000,
        width: 1000,
        height: 800,
        durationSec: null,
        status: MediaProcessingStatus.READY,
        deletedAt: null,
      },
    ],
    [
      'asset_pending_a',
      {
        id: 'asset_pending_a',
        ownerId: 'user_talent_a',
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.GENERAL_TALENT,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/posts/user_talent_a/pending',
        secureUrl: null,
        thumbnailUrl: null,
        mimeType: 'image/jpeg',
        format: null,
        sizeBytes: 50000,
        width: null,
        height: null,
        durationSec: null,
        status: MediaProcessingStatus.PENDING_UPLOAD,
        deletedAt: null,
      },
    ],
    [
      'asset_deleted_a',
      {
        id: 'asset_deleted_a',
        ownerId: 'user_talent_a',
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.GENERAL_TALENT,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/posts/user_talent_a/deleted',
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/deleted.jpg',
        thumbnailUrl: null,
        mimeType: 'image/jpeg',
        format: 'jpg',
        sizeBytes: 50000,
        width: 500,
        height: 500,
        durationSec: null,
        status: MediaProcessingStatus.DELETED,
        deletedAt: new Date(),
      },
    ],
    [
      'asset_foreign_b',
      {
        id: 'asset_foreign_b',
        ownerId: 'user_talent_b',
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.GENERAL_TALENT,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/posts/user_talent_b/foreign',
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/foreign.jpg',
        thumbnailUrl: null,
        mimeType: 'image/jpeg',
        format: 'jpg',
        sizeBytes: 95000,
        width: 800,
        height: 600,
        durationSec: null,
        status: MediaProcessingStatus.READY,
        deletedAt: null,
      },
    ],
  ]);

  const posts = new Map();
  const postMedia = [];

  function hydratePost(post) {
    return {
      ...post,
      category: post.categoryId ? (categories.get(post.categoryId) ?? null) : null,
      mediaAttachments: postMedia
        .filter((pm) => pm.postId === post.id)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((pm) => ({
          ...pm,
          mediaAsset: mediaAssets.get(pm.mediaAssetId),
        })),
    };
  }

  const prisma = {
    talentCategory: {
      findUnique: async ({ where }) => categories.get(where.id) ?? null,
    },
    userProfile: {
      count: async ({ where }) => {
        let count = 0;
        const conditions = where?.OR ?? [];
        for (const prof of userProfiles.values()) {
          if (
            conditions.some(
              (cond) =>
                (cond.avatarAssetId && prof.avatarAssetId === cond.avatarAssetId) ||
                (cond.coverAssetId && prof.coverAssetId === cond.coverAssetId),
            )
          ) {
            count += 1;
          }
        }
        return count;
      },
    },
    portfolioItem: {
      count: async ({ where }) => (portfolioItems.has(where?.mediaAssetId) ? 1 : 0),
    },
    achievement: {
      count: async ({ where }) => (achievementAssets.has(where?.supportingMediaAssetId) ? 1 : 0),
    },
    mediaAsset: {
      findUnique: async ({ where }) => mediaAssets.get(where.id) ?? null,
      update: async ({ where, data }) => {
        const asset = mediaAssets.get(where.id);
        Object.assign(asset, data);
        return asset;
      },
    },
    post: {
      findMany: async ({ where }) =>
        [...posts.values()]
          .filter(
            (p) =>
              (!where?.authorId || p.authorId === where.authorId) &&
              (where?.deletedAt === undefined || p.deletedAt === where.deletedAt),
          )
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map(hydratePost),
      findUnique: async ({ where }) => {
        const found = posts.get(where.id);
        return found ? hydratePost(found) : null;
      },
      create: async ({ data }) => {
        const id = `post_${seq++}`;
        const now = new Date(1765820000000 + seq * 1000);
        const rec = {
          id,
          authorId: data.authorId,
          caption: data.caption,
          categoryId: data.categoryId ?? null,
          visibility: data.visibility ?? ProfileVisibility.PUBLIC,
          likeCount: 0,
          commentCount: 0,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        posts.set(id, rec);
        for (const att of data.mediaAttachments?.create ?? []) {
          postMedia.push({
            id: `pm_${seq++}`,
            postId: id,
            mediaAssetId: att.mediaAssetId,
            sortOrder: att.sortOrder,
            createdAt: now,
          });
        }
        return hydratePost(rec);
      },
      update: async ({ where, data }) => {
        const existing = posts.get(where.id);
        Object.assign(existing, data, { updatedAt: new Date() });
        return hydratePost(existing);
      },
    },
    postMedia: {
      count: async ({ where }) => {
        let count = 0;
        for (const pm of postMedia) {
          if (where?.mediaAssetId && pm.mediaAssetId !== where.mediaAssetId) continue;
          const p = posts.get(pm.postId);
          if (where?.post?.deletedAt === null && (!p || p.deletedAt !== null)) continue;
          count += 1;
        }
        return count;
      },
      deleteMany: async ({ where }) => {
        let count = 0;
        for (let i = postMedia.length - 1; i >= 0; i -= 1) {
          if (postMedia[i].postId === where.postId) {
            postMedia.splice(i, 1);
            count += 1;
          }
        }
        return { count };
      },
      createMany: async ({ data }) => {
        for (const item of data) {
          postMedia.push({
            id: `pm_${seq++}`,
            postId: item.postId,
            mediaAssetId: item.mediaAssetId,
            sortOrder: item.sortOrder,
            createdAt: new Date(),
          });
        }
        return { count: data.length };
      },
    },
    competitionSubmissionMedia: { count: async () => 0 },
    competitionSubmissionVersionMedia: { count: async () => 0 },
    $queryRaw: async () => [],
    $transaction: async (cb) => cb(prisma),
  };

  const mediaStorageService = {
    deleteAsset: async ({ publicId }) => {
      deletedRemoteAssets.push(publicId);
    },
  };

  const mediaService = new MediaService(prisma, { get: () => undefined }, mediaStorageService);
  const postsService = new PostsService(prisma, mediaService);

  return {
    prisma,
    mediaService,
    postsService,
    mediaAssets,
    deletedRemoteAssets,
  };
}

function makeTalentUser(id = 'user_talent_a', roles = [UserRole.TALENT]) {
  return {
    id,
    email: `${id}@example.com`,
    fullName: `Creator ${id}`,
    role: roles[0],
    roles,
    permissions: resolvePermissionsForRoles(roles),
    onboardingComplete: true,
    emailVerified: true,
    status: AccountStatus.ACTIVE,
    createdAt: new Date(),
  };
}

test('Posts auth and RBAC guards enforce 401 unauthenticated and 403 non-TALENT/missing content:publish_self', async () => {
  const sessionGuard = new SessionAuthGuard({
    validateSession: async () => null,
    getCookieConfig: () => ({ cookieName: 'th_session' }),
  });

  await assert.rejects(
    sessionGuard.canActivate({
      switchToHttp: () => ({
        getRequest: () => ({ headers: {} }),
        getResponse: () => ({ clearCookie: () => undefined }),
      }),
    }),
    UnauthorizedException,
  );

  const rbacGuard = new RbacGuard(new Reflector(), new RbacService());

  const recruiterCtx = {
    getHandler: () => PostsController.prototype.createPost,
    getClass: () => PostsController,
    switchToHttp: () => ({
      getRequest: () => ({
        authUser: makeTalentUser('rec_1', [UserRole.RECRUITER]),
      }),
    }),
  };
  assert.throws(() => rbacGuard.canActivate(recruiterCtx), ForbiddenException);

  const talentCtx = {
    getHandler: () => PostsController.prototype.createPost,
    getClass: () => PostsController,
    switchToHttp: () => ({
      getRequest: () => ({ authUser: makeTalentUser('user_talent_a') }),
    }),
  };
  assert.equal(rbacGuard.canActivate(talentCtx), true);
});

test('Post DTOs reject mass assignment, FOLLOWERS_ONLY visibility, forged URLs, and invalid attachment counts', async () => {
  await assert.rejects(
    pipe.transform(
      {
        caption: 'Mass assignment test',
        mediaAssetIds: ['asset_photo_1'],
        authorId: 'user_other',
        likeCount: 999,
      },
      { type: 'body', metatype: CreatePostDto },
    ),
    BadRequestException,
  );

  await assert.rejects(
    pipe.transform(
      {
        caption: 'Unsupported visibility',
        mediaAssetIds: ['asset_photo_1'],
        visibility: 'FOLLOWERS_ONLY',
      },
      { type: 'body', metatype: CreatePostDto },
    ),
    BadRequestException,
  );

  await assert.rejects(
    pipe.transform(
      {
        caption: 'Forged URL',
        mediaAssetIds: ['https://evil.example.com/pic.jpg'],
      },
      { type: 'body', metatype: CreatePostDto },
    ),
    BadRequestException,
  );

  await assert.rejects(
    pipe.transform(
      { caption: 'Zero media', mediaAssetIds: [] },
      { type: 'body', metatype: CreatePostDto },
    ),
    BadRequestException,
  );

  await assert.rejects(
    pipe.transform(
      {
        caption: 'Too many attachments',
        mediaAssetIds: Array.from({ length: 11 }, (_, i) => `asset_id_${i}_xx`),
      },
      { type: 'body', metatype: UpdatePostDto },
    ),
    BadRequestException,
  );
});

test('PostsService supports create, retrieve, edit, reorder media, soft delete, and ownership isolation', async () => {
  const { postsService } = createPostsMemoryHarness();
  const talentA = makeTalentUser('user_talent_a');
  const talentB = makeTalentUser('user_talent_b');

  // Reject unready, deleted, foreign media, duplicates, and inactive category
  await assert.rejects(
    () =>
      postsService.createPost(talentA, {
        caption: 'Pending',
        mediaAssetIds: ['asset_pending_a'],
      }),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      postsService.createPost(talentA, {
        caption: 'Deleted',
        mediaAssetIds: ['asset_deleted_a'],
      }),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      postsService.createPost(talentA, {
        caption: 'Foreign',
        mediaAssetIds: ['asset_foreign_b'],
      }),
    ForbiddenException,
  );
  await assert.rejects(
    () =>
      postsService.createPost(talentA, {
        caption: 'Dupes',
        mediaAssetIds: ['asset_photo_1', 'asset_photo_1'],
      }),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      postsService.createPost(talentA, {
        caption: 'Bad Cat',
        categoryId: 'cat_inactive',
        mediaAssetIds: ['asset_photo_1'],
      }),
    BadRequestException,
  );

  // Create multi-media post
  const created = await postsService.createPost(talentA, {
    caption: 'Live stage rehearsal',
    categoryId: 'cat_singing',
    mediaAssetIds: ['asset_photo_1', 'asset_video_2'],
    visibility: ProfileVisibility.PUBLIC,
  });
  assert.equal(created.post.media.length, 2);
  assert.deepEqual(
    created.post.media.map((m) => ({ id: m.mediaAssetId, order: m.sortOrder })),
    [
      { id: 'asset_photo_1', order: 0 },
      { id: 'asset_video_2', order: 1 },
    ],
  );

  // Cross-user access rejected with 403
  await assert.rejects(
    () => postsService.getMyPostById(talentB, created.post.id),
    ForbiddenException,
  );
  await assert.rejects(
    () => postsService.updatePost(talentB, created.post.id, { caption: 'Hijack' }),
    ForbiddenException,
  );
  await assert.rejects(() => postsService.deletePost(talentB, created.post.id), ForbiddenException);

  // Update caption, visibility -> PRIVATE, and reverse media order
  const updated = await postsService.updatePost(talentA, created.post.id, {
    caption: 'Updated acoustic cut',
    visibility: ProfileVisibility.PRIVATE,
    mediaAssetIds: ['asset_video_2', 'asset_photo_1'],
  });
  assert.equal(updated.post.caption, 'Updated acoustic cut');
  assert.equal(updated.post.visibility, ProfileVisibility.PRIVATE);
  assert.deepEqual(
    updated.post.media.map((m) => ({ id: m.mediaAssetId, order: m.sortOrder })),
    [
      { id: 'asset_video_2', order: 0 },
      { id: 'asset_photo_1', order: 1 },
    ],
  );

  // Soft delete excludes post from list & rejects future get/patch/delete with 404
  const deleted = await postsService.deletePost(talentA, created.post.id);
  assert.equal(deleted.deleted, true);

  const list = await postsService.getMyPosts(talentA);
  assert.equal(list.posts.length, 0);

  await assert.rejects(
    () => postsService.getMyPostById(talentA, created.post.id),
    NotFoundException,
  );
  await assert.rejects(
    () => postsService.updatePost(talentA, created.post.id, { caption: 'Dead' }),
    NotFoundException,
  );
  await assert.rejects(() => postsService.deletePost(talentA, created.post.id), NotFoundException);
});

test('Media reference protection guards active post media and cleans up only unreferenced assets', async () => {
  const { postsService, mediaService, mediaAssets, deletedRemoteAssets } =
    createPostsMemoryHarness();
  const talentA = makeTalentUser('user_talent_a');

  // Post 1 uses avatar, portfolio, achievement, and unshared photo1
  const post1 = await postsService.createPost(talentA, {
    caption: 'Shared media post',
    mediaAssetIds: [
      'asset_shared_avatar',
      'asset_shared_portfolio',
      'asset_shared_achievement',
      'asset_photo_1',
    ],
  });

  // Post 2 also uses video2 + photo1
  const post2 = await postsService.createPost(talentA, {
    caption: 'Second post sharing photo1',
    mediaAssetIds: ['asset_photo_1', 'asset_video_2'],
  });

  // Direct DELETE /api/media/:id must reject while active post references it
  await assert.rejects(() => mediaService.deleteAsset(talentA, 'asset_photo_1'), ConflictException);

  // Removing photo1 from post1 preserves photo1 because post2 still uses it
  await postsService.updatePost(talentA, post1.post.id, {
    mediaAssetIds: ['asset_shared_avatar', 'asset_shared_portfolio', 'asset_shared_achievement'],
  });
  assert.equal(mediaAssets.get('asset_photo_1').status, MediaProcessingStatus.READY);

  // Deleting post1 preserves avatar, portfolio, and achievement assets (all used elsewhere)
  const del1 = await postsService.deletePost(talentA, post1.post.id);
  assert.deepEqual(del1.deletedMediaAssetIds, []);
  assert.equal(mediaAssets.get('asset_shared_avatar').status, MediaProcessingStatus.READY);
  assert.equal(mediaAssets.get('asset_shared_portfolio').status, MediaProcessingStatus.READY);
  assert.equal(mediaAssets.get('asset_shared_achievement').status, MediaProcessingStatus.READY);

  // Deleting post2 cleans up both photo1 and video2 (0 references left)
  const del2 = await postsService.deletePost(talentA, post2.post.id);
  assert.deepEqual(del2.deletedMediaAssetIds.sort(), ['asset_photo_1', 'asset_video_2']);
  assert.equal(mediaAssets.get('asset_photo_1').status, MediaProcessingStatus.DELETED);
  assert.equal(mediaAssets.get('asset_video_2').status, MediaProcessingStatus.DELETED);
  assert.equal(deletedRemoteAssets.length, 2);
});

test('PostsController wraps standard success envelopes cleanly', async () => {
  const { postsService } = createPostsMemoryHarness();
  const controller = new PostsController(postsService);
  const talentA = makeTalentUser('user_talent_a');

  const created = await controller.createPost(talentA, {
    caption: 'Controller check',
    mediaAssetIds: ['asset_photo_1'],
  });
  assert.equal(created.success, true);
  assert.equal(created.data.post.caption, 'Controller check');

  const list = await controller.getMyPosts(talentA);
  assert.equal(list.success, true);
  assert.equal(list.data.posts.length, 1);
});
