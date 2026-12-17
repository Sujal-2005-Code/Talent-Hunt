import assert from 'node:assert/strict';
import test from 'node:test';
import { BadRequestException, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import {
  AccountStatus,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  OnboardingProgressState,
  ProfileVisibility,
  UserRole,
} from '@prisma/client';
import { FeedQueryDto } from '../dist/feed/dto/feed-query.dto.js';
import { FeedController } from '../dist/feed/feed.controller.js';
import { FeedService } from '../dist/feed/feed.service.js';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function createFeedHarness() {
  const categories = [
    {
      id: 'cat_singing',
      slug: 'singing',
      name: 'Singing',
      description: 'Vocalists',
      isActive: true,
      sortOrder: 1,
    },
    {
      id: 'cat_dance',
      slug: 'dance',
      name: 'Dance',
      description: 'Choreography',
      isActive: true,
      sortOrder: 2,
    },
    {
      id: 'cat_old',
      slug: 'archived',
      name: 'Archived',
      description: 'Old',
      isActive: false,
      sortOrder: 3,
    },
  ];

  const users = new Map([
    [
      'u_eligible',
      {
        id: 'u_eligible',
        email: 'eligible@talenthunt.local',
        passwordHash: '$argon2id$secret',
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        roles: [UserRole.TALENT],
        profile: {
          displayName: 'Aria Vocal',
          username: 'ariavocal',
          avatarUrl: 'https://cdn.example/aria.jpg',
          visibility: ProfileVisibility.PUBLIC,
          commonStatus: OnboardingProgressState.COMPLETED,
        },
        talentProfile: {
          onboardingStatus: OnboardingProgressState.COMPLETED,
          primaryCategory: categories[0],
        },
      },
    ],
    [
      'u_private_profile',
      {
        id: 'u_private_profile',
        email: 'priv@talenthunt.local',
        passwordHash: '$argon2id$secret',
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        roles: [UserRole.TALENT],
        profile: {
          displayName: 'Hidden Creator',
          username: 'hiddencreator',
          avatarUrl: null,
          visibility: ProfileVisibility.PRIVATE,
          commonStatus: OnboardingProgressState.COMPLETED,
        },
        talentProfile: {
          onboardingStatus: OnboardingProgressState.COMPLETED,
          primaryCategory: categories[0],
        },
      },
    ],
    [
      'u_incomplete',
      {
        id: 'u_incomplete',
        email: 'inc@talenthunt.local',
        passwordHash: '$argon2id$secret',
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        roles: [UserRole.TALENT],
        profile: {
          displayName: 'Incomplete',
          username: 'incomplete',
          avatarUrl: null,
          visibility: ProfileVisibility.PUBLIC,
          commonStatus: OnboardingProgressState.COMPLETED,
        },
        talentProfile: {
          onboardingStatus: OnboardingProgressState.IN_PROGRESS,
          primaryCategory: categories[0],
        },
      },
    ],
    [
      'u_unverified',
      {
        id: 'u_unverified',
        email: 'unv@talenthunt.local',
        passwordHash: '$argon2id$secret',
        status: AccountStatus.PENDING_VERIFICATION,
        emailVerified: false,
        roles: [UserRole.TALENT],
        profile: {
          displayName: 'Unverified',
          username: 'unverified',
          avatarUrl: null,
          visibility: ProfileVisibility.PUBLIC,
          commonStatus: OnboardingProgressState.COMPLETED,
        },
        talentProfile: {
          onboardingStatus: OnboardingProgressState.COMPLETED,
          primaryCategory: categories[0],
        },
      },
    ],
    [
      'u_recruiter',
      {
        id: 'u_recruiter',
        email: 'rec@talenthunt.local',
        passwordHash: '$argon2id$secret',
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        roles: [UserRole.RECRUITER],
        profile: {
          displayName: 'Recruiter Only',
          username: 'recruiteronly',
          avatarUrl: null,
          visibility: ProfileVisibility.PUBLIC,
          commonStatus: OnboardingProgressState.COMPLETED,
        },
        talentProfile: {
          onboardingStatus: OnboardingProgressState.COMPLETED,
          primaryCategory: categories[0],
        },
      },
    ],
  ]);

  const readyAsset = (id, order = 0) => ({
    id: `pm_${id}`,
    sortOrder: order,
    createdAt: new Date('2026-12-17T01:00:00.000Z'),
    mediaAsset: {
      id: `media_${id}`,
      providerAssetId: `secret_provider_${id}`,
      resourceType: MediaResourceType.IMAGE,
      category: MediaCategory.PORTFOLIO_PHOTO,
      secureUrl: `https://cdn.example/${id}.jpg`,
      thumbnailUrl: `https://cdn.example/${id}-thumb.jpg`,
      mimeType: 'image/jpeg',
      format: 'jpg',
      width: 1200,
      height: 800,
      durationSec: null,
      status: MediaProcessingStatus.READY,
    },
  });

  const pendingAsset = (id) => ({
    id: `pm_${id}`,
    sortOrder: 0,
    createdAt: new Date('2026-12-17T01:00:00.000Z'),
    mediaAsset: {
      id: `media_${id}`,
      providerAssetId: `secret_provider_${id}`,
      resourceType: MediaResourceType.IMAGE,
      category: MediaCategory.PORTFOLIO_PHOTO,
      secureUrl: null,
      thumbnailUrl: null,
      mimeType: 'image/jpeg',
      format: 'jpg',
      width: null,
      height: null,
      durationSec: null,
      status: MediaProcessingStatus.PENDING_UPLOAD,
    },
  });

  const posts = [
    {
      id: 'post_c',
      authorId: 'u_eligible',
      caption: 'Newest singing post',
      categoryId: 'cat_singing',
      category: categories[0],
      visibility: ProfileVisibility.PUBLIC,
      likeCount: 12,
      commentCount: 3,
      createdAt: new Date('2026-12-17T04:00:00.000Z'),
      deletedAt: null,
      mediaAttachments: [readyAsset('c1', 0), pendingAsset('c_bad')],
    },
    {
      id: 'post_b',
      authorId: 'u_eligible',
      caption: 'Tie-timestamp B',
      categoryId: 'cat_dance',
      category: categories[1],
      visibility: ProfileVisibility.PUBLIC,
      likeCount: 5,
      commentCount: 1,
      createdAt: new Date('2026-12-17T03:00:00.000Z'),
      deletedAt: null,
      mediaAttachments: [readyAsset('b1', 0)],
    },
    {
      id: 'post_a',
      authorId: 'u_eligible',
      caption: 'Tie-timestamp A',
      categoryId: 'cat_singing',
      category: categories[0],
      visibility: ProfileVisibility.PUBLIC,
      likeCount: 2,
      commentCount: 0,
      createdAt: new Date('2026-12-17T03:00:00.000Z'),
      deletedAt: null,
      mediaAttachments: [readyAsset('a1', 0)],
    },
    {
      id: 'post_private',
      authorId: 'u_eligible',
      caption: 'Private post',
      categoryId: 'cat_singing',
      category: categories[0],
      visibility: ProfileVisibility.PRIVATE,
      likeCount: 0,
      commentCount: 0,
      createdAt: new Date('2026-12-17T05:00:00.000Z'),
      deletedAt: null,
      mediaAttachments: [readyAsset('priv', 0)],
    },
    {
      id: 'post_deleted',
      authorId: 'u_eligible',
      caption: 'Deleted post',
      categoryId: 'cat_singing',
      category: categories[0],
      visibility: ProfileVisibility.PUBLIC,
      likeCount: 0,
      commentCount: 0,
      createdAt: new Date('2026-12-17T05:00:00.000Z'),
      deletedAt: new Date('2026-12-17T05:05:00.000Z'),
      mediaAttachments: [readyAsset('del', 0)],
    },
    {
      id: 'post_priv_profile',
      authorId: 'u_private_profile',
      caption: 'Private creator',
      categoryId: 'cat_singing',
      category: categories[0],
      visibility: ProfileVisibility.PUBLIC,
      likeCount: 0,
      commentCount: 0,
      createdAt: new Date('2026-12-17T05:00:00.000Z'),
      deletedAt: null,
      mediaAttachments: [readyAsset('pp', 0)],
    },
    {
      id: 'post_inc_profile',
      authorId: 'u_incomplete',
      caption: 'Incomplete creator',
      categoryId: 'cat_singing',
      category: categories[0],
      visibility: ProfileVisibility.PUBLIC,
      likeCount: 0,
      commentCount: 0,
      createdAt: new Date('2026-12-17T05:00:00.000Z'),
      deletedAt: null,
      mediaAttachments: [readyAsset('inc', 0)],
    },
    {
      id: 'post_unverified',
      authorId: 'u_unverified',
      caption: 'Unverified creator',
      categoryId: 'cat_singing',
      category: categories[0],
      visibility: ProfileVisibility.PUBLIC,
      likeCount: 0,
      commentCount: 0,
      createdAt: new Date('2026-12-17T05:00:00.000Z'),
      deletedAt: null,
      mediaAttachments: [readyAsset('unv', 0)],
    },
    {
      id: 'post_recruiter',
      authorId: 'u_recruiter',
      caption: 'Recruiter non-talent',
      categoryId: 'cat_singing',
      category: categories[0],
      visibility: ProfileVisibility.PUBLIC,
      likeCount: 0,
      commentCount: 0,
      createdAt: new Date('2026-12-17T05:00:00.000Z'),
      deletedAt: null,
      mediaAttachments: [readyAsset('rec', 0)],
    },
    {
      id: 'post_unready_media',
      authorId: 'u_eligible',
      caption: 'Only pending media',
      categoryId: 'cat_singing',
      category: categories[0],
      visibility: ProfileVisibility.PUBLIC,
      likeCount: 0,
      commentCount: 0,
      createdAt: new Date('2026-12-17T05:00:00.000Z'),
      deletedAt: null,
      mediaAttachments: [pendingAsset('only_pending')],
    },
  ];

  const prisma = {
    talentCategory: {
      findMany: async ({ where }) =>
        categories
          .filter((c) => (where?.isActive !== undefined ? c.isActive === where.isActive : true))
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map(({ slug, name, description }) => ({ slug, name, description })),
    },
    post: {
      findMany: async ({ where, take }) => {
        const andList = where?.AND ?? [];
        const categoryCond = andList.find((c) => c.category);
        const orCond = andList.find((c) => c.OR);

        let filtered = posts.filter((post) => {
          if (post.deletedAt !== null) return false;
          if (post.visibility !== ProfileVisibility.PUBLIC) return false;
          const author = users.get(post.authorId);
          if (!author) return false;
          if (author.status !== AccountStatus.ACTIVE || !author.emailVerified) return false;
          if (!author.roles.includes(UserRole.TALENT)) return false;
          if (
            author.profile.visibility !== ProfileVisibility.PUBLIC ||
            author.profile.commonStatus !== OnboardingProgressState.COMPLETED ||
            !author.profile.username
          ) {
            return false;
          }
          if (author.talentProfile.onboardingStatus !== OnboardingProgressState.COMPLETED) {
            return false;
          }
          const readyMedia = post.mediaAttachments.filter(
            (att) =>
              att.mediaAsset.status === MediaProcessingStatus.READY && att.mediaAsset.secureUrl,
          );
          if (readyMedia.length === 0) return false;

          if (categoryCond) {
            if (!post.category || !post.category.isActive) return false;
            if (post.category.slug !== categoryCond.category.is.slug) return false;
          }

          if (orCond) {
            const ltDate = orCond.OR[0].createdAt.lt;
            const eqDate = orCond.OR[1].AND[0].createdAt;
            const ltId = orCond.OR[1].AND[1].id.lt;
            const matchesCursor =
              post.createdAt < ltDate ||
              (post.createdAt.getTime() === eqDate.getTime() && post.id < ltId);
            if (!matchesCursor) return false;
          }

          return true;
        });

        filtered.sort((a, b) => {
          const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
          if (timeDiff !== 0) return timeDiff;
          return b.id.localeCompare(a.id);
        });

        return filtered.slice(0, take).map((post) => {
          const author = users.get(post.authorId);
          return {
            id: post.id,
            caption: post.caption,
            likeCount: post.likeCount,
            commentCount: post.commentCount,
            createdAt: post.createdAt,
            category: post.category,
            author: {
              userProfile: author.profile,
              talentProfile: author.talentProfile,
            },
            mediaAttachments: post.mediaAttachments.filter(
              (att) =>
                att.mediaAsset.status === MediaProcessingStatus.READY && att.mediaAsset.secureUrl,
            ),
          };
        });
      },
    },
  };

  const service = new FeedService(prisma);
  const controller = new FeedController(service);
  return { service, controller };
}

test('FeedController serves active categories and public eligible posts only without private leakage', async () => {
  const { controller } = createFeedHarness();

  const categoriesRes = await controller.getCategories();
  assert.deepEqual(
    categoriesRes.data.categories.map((c) => c.slug),
    ['singing', 'dance'],
  );

  const feedRes = await controller.getFeed({});
  assert.deepEqual(
    feedRes.data.posts.map((p) => p.id),
    ['post_c', 'post_b', 'post_a'],
  );
  assert.equal(feedRes.data.hasMore, false);
  assert.equal(feedRes.data.nextCursor, null);

  const serialized = JSON.stringify(feedRes);
  assert.equal(serialized.includes('eligible@talenthunt.local'), false);
  assert.equal(serialized.includes('$argon2id'), false);
  assert.equal(serialized.includes('secret_provider_'), false);
  assert.equal(serialized.includes('u_eligible'), false);

  // Unready attachment on post_c must be stripped
  assert.equal(feedRes.data.posts[0].media.length, 1);
  assert.equal(feedRes.data.posts[0].creator.username, 'ariavocal');
});

test('FeedService supports category filtering and duplicate-free cursor pagination', async () => {
  const { controller } = createFeedHarness();

  const page1 = await controller.getFeed({ limit: 2 });
  assert.deepEqual(
    page1.data.posts.map((p) => p.id),
    ['post_c', 'post_b'],
  );
  assert.equal(page1.data.hasMore, true);
  assert.ok(page1.data.nextCursor);

  const page2 = await controller.getFeed({ limit: 2, cursor: page1.data.nextCursor });
  assert.deepEqual(
    page2.data.posts.map((p) => p.id),
    ['post_a'],
  );
  assert.equal(page2.data.hasMore, false);
  assert.equal(page2.data.nextCursor, null);

  const singingOnly = await controller.getFeed({ category: '  SINGING ' });
  assert.deepEqual(
    singingOnly.data.posts.map((p) => p.id),
    ['post_c', 'post_a'],
  );
});

test('FeedController and FeedQueryDto reject invalid cursors and require authentication for tab=following', async () => {
  const { controller } = createFeedHarness();

  await assert.rejects(
    () => controller.getFeed({ cursor: 'not-valid-json' }),
    (err) => err instanceof BadRequestException,
  );

  await assert.rejects(
    () => controller.getFeed({ tab: 'following' }),
    (err) => err instanceof UnauthorizedException,
  );

  await assert.rejects(
    () => pipe.transform({ tab: 'invalid_tab' }, { type: 'query', metatype: FeedQueryDto }),
    (err) => err instanceof BadRequestException,
  );
});
