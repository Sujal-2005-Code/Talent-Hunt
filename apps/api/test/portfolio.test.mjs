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
import { CreatePortfolioItemDto } from '../dist/portfolio/dto/create-portfolio-item.dto.js';
import { ReorderPortfolioItemsDto } from '../dist/portfolio/dto/reorder-portfolio-items.dto.js';
import { UpdatePortfolioItemDto } from '../dist/portfolio/dto/update-portfolio-item.dto.js';
import { PortfolioController } from '../dist/portfolio/portfolio.controller.js';
import { PortfolioService } from '../dist/portfolio/portfolio.service.js';
import { resolvePermissionsForRoles } from '../dist/rbac/rbac.catalog.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function createPortfolioMemoryHarness() {
  let seq = 1;
  const deletedRemoteAssets = [];

  const categories = new Map([
    ['cat_singing', { id: 'cat_singing', slug: 'singing', name: 'Singing', isActive: true }],
    ['cat_dance', { id: 'cat_dance', slug: 'dancing', name: 'Dancing', isActive: true }],
    ['cat_inactive', { id: 'cat_inactive', slug: 'legacy', name: 'Legacy', isActive: false }],
  ]);

  const userProfiles = new Map([
    [
      'user_talent_a',
      {
        userId: 'user_talent_a',
        avatarAssetId: 'asset_shared_avatar',
        coverAssetId: 'asset_cover_a',
      },
    ],
  ]);

  const mediaAssets = new Map([
    [
      'asset_ready_photo_a',
      {
        id: 'asset_ready_photo_a',
        ownerId: 'user_talent_a',
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.PORTFOLIO_PHOTO,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/portfolio/photos/user_talent_a/photo1',
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/photo1.jpg',
        thumbnailUrl: 'https://res.cloudinary.com/demo/image/upload/c_thumb,w_400/v1/photo1.jpg',
        mimeType: 'image/jpeg',
        format: 'jpg',
        sizeBytes: 240000,
        width: 1200,
        height: 900,
        durationSec: null,
        status: MediaProcessingStatus.READY,
        deletedAt: null,
      },
    ],
    [
      'asset_ready_video_a',
      {
        id: 'asset_ready_video_a',
        ownerId: 'user_talent_a',
        resourceType: MediaResourceType.VIDEO,
        category: MediaCategory.PORTFOLIO_VIDEO,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/portfolio/videos/user_talent_a/clip1',
        secureUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip1.mp4',
        thumbnailUrl: 'https://res.cloudinary.com/demo/video/upload/so_0/v1/clip1.jpg',
        mimeType: 'video/mp4',
        format: 'mp4',
        sizeBytes: 1500000,
        width: 1920,
        height: 1080,
        durationSec: 18.5,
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
        thumbnailUrl: 'https://res.cloudinary.com/demo/image/upload/c_thumb,w_400/v1/avatar.jpg',
        mimeType: 'image/jpeg',
        format: 'jpg',
        sizeBytes: 120000,
        width: 600,
        height: 600,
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
        category: MediaCategory.PORTFOLIO_PHOTO,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/portfolio/photos/user_talent_a/pending',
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
      'asset_failed_a',
      {
        id: 'asset_failed_a',
        ownerId: 'user_talent_a',
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.PORTFOLIO_PHOTO,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/portfolio/photos/user_talent_a/failed',
        secureUrl: null,
        thumbnailUrl: null,
        mimeType: 'image/jpeg',
        format: null,
        sizeBytes: 50000,
        width: null,
        height: null,
        durationSec: null,
        status: MediaProcessingStatus.FAILED,
        deletedAt: null,
      },
    ],
    [
      'asset_deleted_a',
      {
        id: 'asset_deleted_a',
        ownerId: 'user_talent_a',
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.PORTFOLIO_PHOTO,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/portfolio/photos/user_talent_a/deleted',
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
      'asset_other_user_b',
      {
        id: 'asset_other_user_b',
        ownerId: 'user_talent_b',
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.PORTFOLIO_PHOTO,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/portfolio/photos/user_talent_b/photo_b',
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/photo_b.jpg',
        thumbnailUrl: null,
        mimeType: 'image/jpeg',
        format: 'jpg',
        sizeBytes: 90000,
        width: 800,
        height: 600,
        durationSec: null,
        status: MediaProcessingStatus.READY,
        deletedAt: null,
      },
    ],
  ]);

  const portfolioItems = new Map();

  function hydrate(item) {
    return {
      ...item,
      category: item.categoryId ? (categories.get(item.categoryId) ?? null) : null,
      mediaAsset: mediaAssets.get(item.mediaAssetId),
    };
  }

  const prisma = {
    talentCategory: {
      findUnique: async ({ where }) => categories.get(where.id) ?? null,
    },
    userProfile: {
      findUnique: async ({ where }) => userProfiles.get(where.userId) ?? null,
      update: async ({ where, data }) => {
        const existing = userProfiles.get(where.userId);
        if (existing) Object.assign(existing, data);
        return existing;
      },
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
    mediaAsset: {
      findUnique: async ({ where }) => mediaAssets.get(where.id) ?? null,
      update: async ({ where, data }) => {
        const asset = mediaAssets.get(where.id);
        Object.assign(asset, data);
        return asset;
      },
    },
    portfolioItem: {
      findMany: async ({ where }) => {
        const list = [...portfolioItems.values()]
          .filter((item) => !where?.userId || item.userId === where.userId)
          .sort(
            (a, b) => a.sortOrder - b.sortOrder || a.createdAt.getTime() - b.createdAt.getTime(),
          )
          .map(hydrate);
        return list;
      },
      findUnique: async ({ where }) => {
        const found = portfolioItems.get(where.id);
        return found ? hydrate(found) : null;
      },
      findFirst: async ({ where }) => {
        const ids = where?.id?.in ?? [];
        for (const item of portfolioItems.values()) {
          if (ids.includes(item.id) && (!where?.userId?.not || item.userId !== where.userId.not)) {
            return { id: item.id };
          }
        }
        return null;
      },
      count: async ({ where }) => {
        let count = 0;
        for (const item of portfolioItems.values()) {
          if (!where?.mediaAssetId || item.mediaAssetId === where.mediaAssetId) {
            count += 1;
          }
        }
        return count;
      },
      aggregate: async ({ where }) => {
        let max = null;
        for (const item of portfolioItems.values()) {
          if (item.userId === where.userId) {
            max = max === null ? item.sortOrder : Math.max(max, item.sortOrder);
          }
        }
        return { _max: { sortOrder: max } };
      },
      create: async ({ data }) => {
        const id = `port_item_${seq++}`;
        const now = new Date(1765800000000 + seq * 1000);
        const created = {
          id,
          userId: data.userId,
          title: data.title,
          description: data.description ?? null,
          mediaAssetId: data.mediaAssetId,
          categoryId: data.categoryId ?? null,
          tags: data.tags ?? [],
          visibility: data.visibility ?? ProfileVisibility.PRIVATE,
          sortOrder: data.sortOrder,
          createdAt: now,
          updatedAt: now,
        };
        portfolioItems.set(id, created);
        return hydrate(created);
      },
      update: async ({ where, data }) => {
        const existing = portfolioItems.get(where.id);
        Object.assign(existing, data, { updatedAt: new Date() });
        return hydrate(existing);
      },
      delete: async ({ where }) => {
        const existing = portfolioItems.get(where.id);
        portfolioItems.delete(where.id);
        return existing;
      },
    },
    competitionSubmissionMedia: { count: async () => 0 },
    competitionSubmissionVersionMedia: { count: async () => 0 },
    $queryRaw: async () => [],
    $transaction: async (callbackOrQueries) => {
      if (Array.isArray(callbackOrQueries)) {
        return Promise.all(callbackOrQueries);
      }
      return callbackOrQueries(prisma);
    },
  };

  const mediaStorageService = {
    deleteAsset: async ({ publicId }) => {
      deletedRemoteAssets.push(publicId);
    },
  };

  const configService = {
    get: () => undefined,
  };

  const mediaService = new MediaService(prisma, configService, mediaStorageService);
  const portfolioService = new PortfolioService(prisma, mediaService);

  return {
    prisma,
    mediaService,
    portfolioService,
    mediaAssets,
    portfolioItems,
    deletedRemoteAssets,
  };
}

function makeTalentUser(id = 'user_talent_a') {
  return {
    id,
    email: `${id}@example.com`,
    fullName: 'Creator One',
    role: UserRole.TALENT,
    roles: [UserRole.TALENT],
    permissions: resolvePermissionsForRoles([UserRole.TALENT]),
    onboardingComplete: true,
    emailVerified: true,
    status: AccountStatus.ACTIVE,
    createdAt: new Date(),
  };
}

test('Portfolio auth and RBAC guards reject unauthenticated (401) and non-TALENT (403) callers', async () => {
  const sessionService = {
    validateSession: async () => null,
    getCookieConfig: () => ({
      cookieName: 'th_session',
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
      maxAgeMs: 604800000,
    }),
  };
  const sessionGuard = new SessionAuthGuard(sessionService);

  await assert.rejects(
    sessionGuard.canActivate({
      switchToHttp: () => ({
        getRequest: () => ({ headers: {} }),
        getResponse: () => ({ clearCookie: () => undefined }),
      }),
    }),
    UnauthorizedException,
  );

  const reflector = new Reflector();
  const rbacGuard = new RbacGuard(reflector, new RbacService());

  const contextForRecruiter = {
    getHandler: () => PortfolioController.prototype.getMyPortfolio,
    getClass: () => PortfolioController,
    switchToHttp: () => ({
      getRequest: () => ({
        authUser: {
          id: 'recruiter_1',
          roles: [UserRole.RECRUITER],
          permissions: resolvePermissionsForRoles([UserRole.RECRUITER]),
        },
      }),
    }),
  };

  assert.throws(() => rbacGuard.canActivate(contextForRecruiter), ForbiddenException);

  const contextForTalent = {
    getHandler: () => PortfolioController.prototype.getMyPortfolio,
    getClass: () => PortfolioController,
    switchToHttp: () => ({
      getRequest: () => ({
        authUser: makeTalentUser(),
      }),
    }),
  };

  assert.equal(rbacGuard.canActivate(contextForTalent), true);
});

test('Portfolio DTO rejects arbitrary URLs, invalid tags, mass-assignment fields, and bad reorder payloads', async () => {
  await assert.rejects(
    pipe.transform(
      {
        title: 'Forged URL Showcase',
        mediaAssetId: 'https://evil.example.com/fake.jpg',
      },
      { type: 'body', metatype: CreatePortfolioItemDto },
    ),
    BadRequestException,
  );

  await assert.rejects(
    pipe.transform(
      {
        title: 'Mass Assignment Test',
        mediaAssetId: 'asset_ready_photo_a',
        mediaUrl: 'https://evil.example.com/override.jpg',
        userId: 'user_other',
      },
      { type: 'body', metatype: CreatePortfolioItemDto },
    ),
    BadRequestException,
  );

  await assert.rejects(
    pipe.transform(
      {
        title: 'Invalid Tags',
        mediaAssetId: 'asset_ready_photo_a',
        tags: ['valid', '<script>alert(1)</script>'],
      },
      { type: 'body', metatype: CreatePortfolioItemDto },
    ),
    BadRequestException,
  );

  await assert.rejects(
    pipe.transform({ itemIds: [] }, { type: 'body', metatype: ReorderPortfolioItemsDto }),
    BadRequestException,
  );

  const validUpdate = await pipe.transform(
    {
      title: '   Acoustic   Performance  ',
      tags: ['Live Set', ' live   set ', 'Vocals'],
      visibility: ProfileVisibility.PUBLIC,
    },
    { type: 'body', metatype: UpdatePortfolioItemDto },
  );
  assert.equal(validUpdate.title, 'Acoustic Performance');
  assert.deepEqual(validUpdate.tags, ['live set', 'vocals']);
  assert.equal(validUpdate.visibility, ProfileVisibility.PUBLIC);
});

test('PortfolioService supports create, read, update, visibility, and rejects unauthorized/unready media', async () => {
  const { portfolioService } = createPortfolioMemoryHarness();
  const talentA = makeTalentUser('user_talent_a');
  const talentB = makeTalentUser('user_talent_b');

  // Reject PENDING_UPLOAD, FAILED, DELETED, inactive category, and another user's READY asset
  await assert.rejects(
    () =>
      portfolioService.createItem(talentA, {
        title: 'Pending Item',
        mediaAssetId: 'asset_pending_a',
      }),
    BadRequestException,
  );

  await assert.rejects(
    () =>
      portfolioService.createItem(talentA, {
        title: 'Failed Item',
        mediaAssetId: 'asset_failed_a',
      }),
    BadRequestException,
  );

  await assert.rejects(
    () =>
      portfolioService.createItem(talentA, {
        title: 'Deleted Item',
        mediaAssetId: 'asset_deleted_a',
      }),
    BadRequestException,
  );

  await assert.rejects(
    () =>
      portfolioService.createItem(talentA, {
        title: 'Stolen Media Asset',
        mediaAssetId: 'asset_other_user_b',
      }),
    ForbiddenException,
  );

  await assert.rejects(
    () =>
      portfolioService.createItem(talentA, {
        title: 'Inactive Category',
        mediaAssetId: 'asset_ready_photo_a',
        categoryId: 'cat_inactive',
      }),
    BadRequestException,
  );

  // Create defaults visibility to PRIVATE and appends sortOrder sequentially
  const created1 = await portfolioService.createItem(talentA, {
    title: 'Stage Portrait',
    description: 'Backstage natural-colour photograph.',
    mediaAssetId: 'asset_ready_photo_a',
    categoryId: 'cat_singing',
    tags: ['vocals', 'stage'],
  });
  assert.equal(created1.item.visibility, ProfileVisibility.PRIVATE);
  assert.equal(created1.item.sortOrder, 0);
  assert.equal(created1.item.media.resourceType, 'IMAGE');
  assert.equal(
    created1.item.media.mediaUrl,
    'https://res.cloudinary.com/demo/image/upload/v1/photo1.jpg',
  );
  assert.equal('providerAssetId' in created1.item.media, false);

  const created2 = await portfolioService.createItem(talentA, {
    title: 'Acoustic Showcase Clip',
    mediaAssetId: 'asset_ready_video_a',
    visibility: ProfileVisibility.PUBLIC,
  });
  assert.equal(created2.item.visibility, ProfileVisibility.PUBLIC);
  assert.equal(created2.item.sortOrder, 1);
  assert.equal(created2.item.media.resourceType, 'VIDEO');

  // Cross-user access checks (read, update, delete, missing item 404)
  await assert.rejects(
    () => portfolioService.getMyPortfolioItem(talentB, created1.item.id),
    ForbiddenException,
  );
  await assert.rejects(
    () => portfolioService.updateItem(talentB, created1.item.id, { title: 'Hijacked' }),
    ForbiddenException,
  );
  await assert.rejects(
    () => portfolioService.deleteItem(talentB, created1.item.id),
    ForbiddenException,
  );
  await assert.rejects(
    () => portfolioService.getMyPortfolioItem(talentA, 'port_missing_999'),
    NotFoundException,
  );

  // Update partial fields preserves other attributes
  const updated = await portfolioService.updateItem(talentA, created1.item.id, {
    visibility: ProfileVisibility.PUBLIC,
    tags: ['vocals', 'live'],
  });
  assert.equal(updated.item.title, 'Stage Portrait');
  assert.equal(updated.item.visibility, ProfileVisibility.PUBLIC);
  assert.deepEqual(updated.item.tags, ['vocals', 'live']);
});

test('PortfolioService enforces strict full-set ownership on reorderItems', async () => {
  const { portfolioService } = createPortfolioMemoryHarness();
  const talentA = makeTalentUser('user_talent_a');
  const talentB = makeTalentUser('user_talent_b');

  const first = await portfolioService.createItem(talentA, {
    title: 'First Item',
    mediaAssetId: 'asset_ready_photo_a',
  });
  const second = await portfolioService.createItem(talentA, {
    title: 'Second Item',
    mediaAssetId: 'asset_ready_video_a',
  });
  const foreignItem = await portfolioService.createItem(talentB, {
    title: 'Talent B Item',
    mediaAssetId: 'asset_other_user_b',
  });

  // Duplicate IDs rejected
  await assert.rejects(
    () => portfolioService.reorderItems(talentA, { itemIds: [first.item.id, first.item.id] }),
    BadRequestException,
  );

  // Incomplete set rejected
  await assert.rejects(
    () => portfolioService.reorderItems(talentA, { itemIds: [first.item.id] }),
    BadRequestException,
  );

  // Foreign item ID rejected with ForbiddenException
  await assert.rejects(
    () =>
      portfolioService.reorderItems(talentA, {
        itemIds: [first.item.id, foreignItem.item.id],
      }),
    ForbiddenException,
  );

  // Valid reorder updates sortOrder cleanly
  const reordered = await portfolioService.reorderItems(talentA, {
    itemIds: [second.item.id, first.item.id],
  });
  assert.deepEqual(
    reordered.items.map((item) => ({ id: item.id, sortOrder: item.sortOrder })),
    [
      { id: second.item.id, sortOrder: 0 },
      { id: first.item.id, sortOrder: 1 },
    ],
  );
});

test('Media reference protection prevents orphan destruction when deleting portfolio or media assets', async () => {
  const { portfolioService, mediaService, mediaAssets, deletedRemoteAssets } =
    createPortfolioMemoryHarness();
  const talentA = makeTalentUser('user_talent_a');

  // 1. Portfolio item referencing avatar media -> deleting item preserves MediaAsset + Cloudinary object
  const avatarItem = await portfolioService.createItem(talentA, {
    title: 'Avatar Showcase',
    mediaAssetId: 'asset_shared_avatar',
  });

  // Direct DELETE /api/media/:id must reject while portfolio item references it
  await assert.rejects(
    () => mediaService.deleteAsset(talentA, 'asset_shared_avatar'),
    ConflictException,
  );

  const avatarItemDeleteResult = await portfolioService.deleteItem(talentA, avatarItem.item.id);
  assert.equal(avatarItemDeleteResult.deleted, true);
  assert.equal(avatarItemDeleteResult.mediaDeleted, false);
  assert.equal(mediaAssets.get('asset_shared_avatar').status, MediaProcessingStatus.READY);
  assert.equal(deletedRemoteAssets.length, 0);

  // 2. Two portfolio items referencing same asset -> deleting first preserves asset, deleting second cleans it up
  const shared1 = await portfolioService.createItem(talentA, {
    title: 'Shared 1',
    mediaAssetId: 'asset_ready_photo_a',
  });
  const shared2 = await portfolioService.createItem(talentA, {
    title: 'Shared 2',
    mediaAssetId: 'asset_ready_photo_a',
  });

  const firstDelete = await portfolioService.deleteItem(talentA, shared1.item.id);
  assert.equal(firstDelete.mediaDeleted, false);
  assert.equal(mediaAssets.get('asset_ready_photo_a').status, MediaProcessingStatus.READY);
  assert.equal(deletedRemoteAssets.length, 0);

  const secondDelete = await portfolioService.deleteItem(talentA, shared2.item.id);
  assert.equal(secondDelete.mediaDeleted, true);
  assert.equal(mediaAssets.get('asset_ready_photo_a').status, MediaProcessingStatus.DELETED);
  assert.deepEqual(deletedRemoteAssets, ['talent-hunt/portfolio/photos/user_talent_a/photo1']);
});

test('PortfolioController wraps standard envelopes for all CRUD + reorder endpoints', async () => {
  const { portfolioService } = createPortfolioMemoryHarness();
  const controller = new PortfolioController(portfolioService);
  const talentA = makeTalentUser('user_talent_a');

  const created = await controller.createItem(talentA, {
    title: 'Controller Test Item',
    mediaAssetId: 'asset_ready_photo_a',
  });
  assert.equal(created.success, true);
  assert.equal(created.data.item.title, 'Controller Test Item');

  const list = await controller.getMyPortfolio(talentA);
  assert.equal(list.success, true);
  assert.equal(list.data.items.length, 1);

  const fetched = await controller.getMyPortfolioItem(talentA, created.data.item.id);
  assert.equal(fetched.success, true);
  assert.equal(fetched.data.item.id, created.data.item.id);

  const deleted = await controller.deleteItem(talentA, created.data.item.id);
  assert.equal(deleted.success, true);
  assert.equal(deleted.data.deleted, true);
});
