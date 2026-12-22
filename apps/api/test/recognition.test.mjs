import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  AchievementType,
  AchievementVerificationStatus,
  BadgeCategory,
  BadgeStatus,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  Prisma,
  ProfileVisibility,
  UserRole,
} from '@prisma/client';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { MediaService } from '../dist/media/media.service.js';
import { resolvePermissionsForRoles } from '../dist/rbac/rbac.catalog.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';
import { AchievementsController } from '../dist/recognition/achievements.controller.js';
import { AchievementsService } from '../dist/recognition/achievements.service.js';
import { BadgesController } from '../dist/recognition/badges.controller.js';
import { BadgesService } from '../dist/recognition/badges.service.js';
import { AwardBadgeDto } from '../dist/recognition/dto/award-badge.dto.js';
import { CreateAchievementDto } from '../dist/recognition/dto/create-achievement.dto.js';
import { UpdateAchievementDto } from '../dist/recognition/dto/update-achievement.dto.js';
import { VerifyAchievementDto } from '../dist/recognition/dto/verify-achievement.dto.js';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function createRecognitionHarness() {
  let seq = 1;
  const deletedRemoteAssets = [];

  const users = new Map([
    ['user_talent_a', { id: 'user_talent_a', status: AccountStatus.ACTIVE, emailVerified: true }],
    ['user_talent_b', { id: 'user_talent_b', status: AccountStatus.ACTIVE, emailVerified: true }],
    ['user_mod_1', { id: 'user_mod_1', status: AccountStatus.ACTIVE, emailVerified: true }],
    ['user_admin_1', { id: 'user_admin_1', status: AccountStatus.ACTIVE, emailVerified: true }],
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

  const mediaAssets = new Map([
    [
      'asset_cert_a',
      {
        id: 'asset_cert_a',
        ownerId: 'user_talent_a',
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.GENERAL_TALENT,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/general/user_talent_a/cert1',
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/cert1.jpg',
        thumbnailUrl: 'https://res.cloudinary.com/demo/image/upload/c_thumb,w_400/v1/cert1.jpg',
        mimeType: 'image/jpeg',
        format: 'jpg',
        sizeBytes: 180000,
        width: 1200,
        height: 900,
        durationSec: null,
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
        sizeBytes: 95000,
        width: 500,
        height: 500,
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
        providerAssetId: 'talent-hunt/general/user_talent_a/pending',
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
      'asset_foreign_b',
      {
        id: 'asset_foreign_b',
        ownerId: 'user_talent_b',
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.GENERAL_TALENT,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/general/user_talent_b/cert_b',
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/cert_b.jpg',
        thumbnailUrl: null,
        mimeType: 'image/jpeg',
        format: 'jpg',
        sizeBytes: 80000,
        width: 800,
        height: 600,
        durationSec: null,
        status: MediaProcessingStatus.READY,
        deletedAt: null,
      },
    ],
  ]);

  const badges = new Map([
    [
      'badge_verified',
      {
        id: 'badge_verified',
        slug: 'verified-achievement',
        name: 'Verified Achievement',
        description: 'Had an achievement verified.',
        iconKey: 'shield-check',
        imageUrl: null,
        category: BadgeCategory.VERIFICATION,
        criteriaKey: 'ACHIEVEMENT_REVIEW_VERIFIED',
        criteriaSummary: 'Receive an official VERIFIED decision.',
        allowMultiple: false,
        isActive: true,
        sortOrder: 4,
      },
    ],
    [
      'badge_winner',
      {
        id: 'badge_winner',
        slug: 'competition-winner',
        name: 'Competition Winner',
        description: 'Won a Talent Arena competition.',
        iconKey: 'award',
        imageUrl: null,
        category: BadgeCategory.COMPETITION,
        criteriaKey: 'COMPETITION_OFFICIAL_WIN',
        criteriaSummary: 'Official competition win.',
        allowMultiple: false,
        isActive: true,
        sortOrder: 3,
      },
    ],
  ]);

  const achievements = new Map();
  const auditLogs = [];
  const userBadges = new Map();

  function hydrateAchievement(item) {
    return {
      ...item,
      supportingMediaAsset: item.supportingMediaAssetId
        ? (mediaAssets.get(item.supportingMediaAssetId) ?? null)
        : null,
      verificationAudits: auditLogs
        .filter((log) => log.achievementId === item.id)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
    };
  }

  function hydrateAward(award) {
    const badge = [...badges.values()].find((b) => b.id === award.badgeId);
    const ach = award.relatedAchievementId ? achievements.get(award.relatedAchievementId) : null;
    return {
      ...award,
      badge,
      relatedAchievement: ach
        ? {
            id: ach.id,
            title: ach.title,
            verificationStatus: ach.verificationStatus,
          }
        : null,
    };
  }

  const prisma = {
    user: {
      findUnique: async ({ where }) => users.get(where.id) ?? null,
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
      count: async () => 0,
    },
    mediaAsset: {
      findUnique: async ({ where }) => mediaAssets.get(where.id) ?? null,
      update: async ({ where, data }) => {
        const asset = mediaAssets.get(where.id);
        Object.assign(asset, data);
        return asset;
      },
    },
    achievement: {
      findMany: async ({ where }) =>
        [...achievements.values()]
          .filter((a) => !where?.userId || a.userId === where.userId)
          .map(hydrateAchievement),
      findUnique: async ({ where }) => {
        const found = achievements.get(where.id);
        return found ? hydrateAchievement(found) : null;
      },
      findUniqueOrThrow: async ({ where }) => {
        const found = achievements.get(where.id);
        if (!found) throw new Error('Not found');
        return hydrateAchievement(found);
      },
      count: async ({ where }) => {
        let count = 0;
        for (const ach of achievements.values()) {
          if (
            where?.supportingMediaAssetId &&
            ach.supportingMediaAssetId !== where.supportingMediaAssetId
          ) {
            continue;
          }
          if (where?.userId && ach.userId !== where.userId) continue;
          if (where?.verificationStatus && ach.verificationStatus !== where.verificationStatus) {
            continue;
          }
          count += 1;
        }
        return count;
      },
      create: async ({ data }) => {
        const id = `ach_${seq++}`;
        const now = new Date(1765810000000 + seq * 1000);
        const rec = {
          id,
          userId: data.userId,
          title: data.title,
          description: data.description ?? null,
          achievementType: data.achievementType,
          issuingOrganization: data.issuingOrganization,
          issueDate: data.issueDate,
          achievementUrl: data.achievementUrl ?? null,
          supportingMediaAssetId: data.supportingMediaAssetId ?? null,
          visibility: data.visibility ?? ProfileVisibility.PRIVATE,
          verificationStatus: data.verificationStatus ?? AchievementVerificationStatus.UNVERIFIED,
          verificationSubmittedAt: null,
          verifiedByUserId: null,
          verifiedAt: null,
          rejectionReason: null,
          createdAt: now,
          updatedAt: now,
        };
        achievements.set(id, rec);
        return hydrateAchievement(rec);
      },
      update: async ({ where, data }) => {
        const existing = achievements.get(where.id);
        Object.assign(existing, data, { updatedAt: new Date() });
        return hydrateAchievement(existing);
      },
      delete: async ({ where }) => {
        const existing = achievements.get(where.id);
        achievements.delete(where.id);
        return existing;
      },
    },
    achievementVerificationAudit: {
      create: async ({ data }) => {
        const log = {
          id: `audit_${seq++}`,
          ...data,
          createdAt: new Date(Date.now() + seq),
        };
        auditLogs.push(log);
        return log;
      },
    },
    badge: {
      findMany: async ({ where }) =>
        [...badges.values()].filter((b) => !where?.isActive || b.isActive),
      findUnique: async ({ where }) =>
        [...badges.values()].find((b) => b.slug === where.slug || b.id === where.id) ?? null,
    },
    userBadge: {
      findMany: async ({ where }) =>
        [...userBadges.values()]
          .filter(
            (u) =>
              (!where?.userId || u.userId === where.userId) &&
              (!where?.status || u.status === where.status),
          )
          .map(hydrateAward),
      findUnique: async ({ where }) => {
        if (where.id) {
          const found = userBadges.get(where.id);
          return found ? hydrateAward(found) : null;
        }
        const key = where.userId_badgeId_dedupKey;
        if (key) {
          for (const u of userBadges.values()) {
            if (
              u.userId === key.userId &&
              u.badgeId === key.badgeId &&
              u.dedupKey === key.dedupKey
            ) {
              return hydrateAward(u);
            }
          }
        }
        return null;
      },
      create: async ({ data }) => {
        for (const u of userBadges.values()) {
          if (
            u.userId === data.userId &&
            u.badgeId === data.badgeId &&
            u.dedupKey === data.dedupKey
          ) {
            throw new Prisma.PrismaClientKnownRequestError('Duplicate badge award', {
              code: 'P2002',
              clientVersion: '6.19.3',
            });
          }
        }
        const id = `ub_${seq++}`;
        const rec = {
          id,
          status: BadgeStatus.ACTIVE,
          awardedAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        userBadges.set(id, rec);
        return hydrateAward(rec);
      },
      upsert: async ({ where, update, create }) => {
        const key = where.userId_badgeId_dedupKey;
        for (const u of userBadges.values()) {
          if (u.userId === key.userId && u.badgeId === key.badgeId && u.dedupKey === key.dedupKey) {
            Object.assign(u, update);
            return hydrateAward(u);
          }
        }
        const id = `ub_${seq++}`;
        const rec = { id, status: BadgeStatus.ACTIVE, awardedAt: new Date(), ...create };
        userBadges.set(id, rec);
        return hydrateAward(rec);
      },
      update: async ({ where, data }) => {
        const rec = userBadges.get(where.id);
        Object.assign(rec, data);
        return hydrateAward(rec);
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
  const badgesService = new BadgesService(prisma);
  const achievementsService = new AchievementsService(prisma, mediaService, badgesService);

  return {
    prisma,
    mediaService,
    badgesService,
    achievementsService,
    mediaAssets,
    auditLogs,
    deletedRemoteAssets,
  };
}

function makeSessionUser(id, roles) {
  return {
    id,
    email: `${id}@example.com`,
    fullName: `User ${id}`,
    role: roles[0],
    roles,
    permissions: resolvePermissionsForRoles(roles),
    onboardingComplete: true,
    emailVerified: true,
    status: AccountStatus.ACTIVE,
    createdAt: new Date(),
  };
}

test('Recognition RBAC guards separate creator self-service from moderator verification and admin badge issuance', async () => {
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
    getHandler: () => AchievementsController.prototype.createAchievement,
    getClass: () => AchievementsController,
    switchToHttp: () => ({
      getRequest: () => ({ authUser: makeSessionUser('rec_1', [UserRole.RECRUITER]) }),
    }),
  };
  assert.throws(() => rbacGuard.canActivate(recruiterCtx), ForbiddenException);

  // TALENT cannot call verify endpoint or awardBadge endpoint
  const talentVerifyCtx = {
    getHandler: () => AchievementsController.prototype.verifyAchievement,
    getClass: () => AchievementsController,
    switchToHttp: () => ({
      getRequest: () => ({ authUser: makeSessionUser('user_talent_a', [UserRole.TALENT]) }),
    }),
  };
  assert.throws(() => rbacGuard.canActivate(talentVerifyCtx), ForbiddenException);

  const talentAwardCtx = {
    getHandler: () => BadgesController.prototype.awardBadge,
    getClass: () => BadgesController,
    switchToHttp: () => ({
      getRequest: () => ({ authUser: makeSessionUser('user_talent_a', [UserRole.TALENT]) }),
    }),
  };
  assert.throws(() => rbacGuard.canActivate(talentAwardCtx), ForbiddenException);

  // MODERATOR can verify achievements, ADMIN can award badges
  const modVerifyCtx = {
    getHandler: () => AchievementsController.prototype.verifyAchievement,
    getClass: () => AchievementsController,
    switchToHttp: () => ({
      getRequest: () => ({ authUser: makeSessionUser('user_mod_1', [UserRole.MODERATOR]) }),
    }),
  };
  assert.equal(rbacGuard.canActivate(modVerifyCtx), true);

  const adminAwardCtx = {
    getHandler: () => BadgesController.prototype.awardBadge,
    getClass: () => BadgesController,
    switchToHttp: () => ({
      getRequest: () => ({ authUser: makeSessionUser('user_admin_1', [UserRole.ADMIN]) }),
    }),
  };
  assert.equal(rbacGuard.canActivate(adminAwardCtx), true);
});

test('Achievement DTOs reject mass assignment of verification status, forged media URLs, and empty rejection reasons', async () => {
  await assert.rejects(
    pipe.transform(
      {
        title: 'Self-Verified Attempt',
        achievementType: AchievementType.AWARD,
        issuingOrganization: 'Org',
        issueDate: '2025-10-10',
        verificationStatus: AchievementVerificationStatus.VERIFIED,
      },
      { type: 'body', metatype: CreateAchievementDto },
    ),
    BadRequestException,
  );

  await assert.rejects(
    pipe.transform(
      {
        title: 'Forged Attachment URL',
        achievementType: AchievementType.CERTIFICATE,
        issuingOrganization: 'Academy',
        issueDate: '2025-10-10',
        supportingMediaAssetId: 'https://evil.example.com/cert.png',
      },
      { type: 'body', metatype: CreateAchievementDto },
    ),
    BadRequestException,
  );

  await assert.rejects(
    pipe.transform(
      { verificationStatus: AchievementVerificationStatus.VERIFIED },
      { type: 'body', metatype: UpdateAchievementDto },
    ),
    BadRequestException,
  );

  await assert.rejects(
    pipe.transform(
      { decision: 'REJECTED', rejectionReason: 'no' },
      { type: 'body', metatype: VerifyAchievementDto },
    ),
    BadRequestException,
  );
});

test('AchievementsService lifecycle: UNVERIFIED default, verification audit trail, claim edit reset, and reference protection', async () => {
  const {
    achievementsService,
    badgesService,
    mediaService,
    mediaAssets,
    auditLogs,
    deletedRemoteAssets,
  } = createRecognitionHarness();

  const talentA = makeSessionUser('user_talent_a', [UserRole.TALENT]);
  const talentB = makeSessionUser('user_talent_b', [UserRole.TALENT]);
  const mod1 = makeSessionUser('user_mod_1', [UserRole.MODERATOR]);

  // Reject unready or foreign supporting media
  await assert.rejects(
    () =>
      achievementsService.createAchievement(talentA, {
        title: 'Pending Cert',
        achievementType: AchievementType.CERTIFICATE,
        issuingOrganization: 'Music Conservatory',
        issueDate: '2025-05-01',
        supportingMediaAssetId: 'asset_pending_a',
      }),
    BadRequestException,
  );

  await assert.rejects(
    () =>
      achievementsService.createAchievement(talentA, {
        title: 'Stolen Cert',
        achievementType: AchievementType.CERTIFICATE,
        issuingOrganization: 'Music Conservatory',
        issueDate: '2025-05-01',
        supportingMediaAssetId: 'asset_foreign_b',
      }),
    ForbiddenException,
  );

  // Create achievement -> defaults to PRIVATE & UNVERIFIED
  const created = await achievementsService.createAchievement(talentA, {
    title: 'National Singing Winner',
    achievementType: AchievementType.COMPETITION_WINNER,
    issuingOrganization: 'All India Music Guild',
    issueDate: '2025-05-01',
    supportingMediaAssetId: 'asset_cert_a',
  });
  assert.equal(created.achievement.verificationStatus, AchievementVerificationStatus.UNVERIFIED);
  assert.equal(created.achievement.visibility, ProfileVisibility.PRIVATE);

  // Cross-user read/update/submit/delete -> 403
  await assert.rejects(
    () => achievementsService.getMyAchievementById(talentB, created.achievement.id),
    ForbiddenException,
  );
  await assert.rejects(
    () => achievementsService.submitForVerification(talentB, created.achievement.id),
    ForbiddenException,
  );
  await assert.rejects(
    () => achievementsService.deleteAchievement(talentB, created.achievement.id),
    ForbiddenException,
  );

  // Direct media deletion while attached to achievement -> 409 Conflict
  await assert.rejects(() => mediaService.deleteAsset(talentA, 'asset_cert_a'), ConflictException);

  // Submitting for verification -> PENDING_REVIEW + audit entry
  const submitted = await achievementsService.submitForVerification(
    talentA,
    created.achievement.id,
  );
  assert.equal(
    submitted.achievement.verificationStatus,
    AchievementVerificationStatus.PENDING_REVIEW,
  );

  // Cannot double submit while PENDING_REVIEW
  await assert.rejects(
    () => achievementsService.submitForVerification(talentA, created.achievement.id),
    ConflictException,
  );

  // Multi-role reviewer who owns the achievement cannot self-verify
  const multiRoleOwner = makeSessionUser('user_talent_a', [UserRole.TALENT, UserRole.MODERATOR]);
  await assert.rejects(
    () =>
      achievementsService.verifyAchievement(multiRoleOwner, created.achievement.id, {
        decision: 'VERIFIED',
      }),
    ForbiddenException,
  );

  // Moderator approves -> VERIFIED + audit entry + Verified Achievement official badge awarded once
  const verified = await achievementsService.verifyAchievement(mod1, created.achievement.id, {
    decision: 'VERIFIED',
  });
  assert.equal(verified.achievement.verificationStatus, AchievementVerificationStatus.VERIFIED);
  assert.ok(verified.achievement.verifiedAt);

  const earnedAfterVerify = await badgesService.getMyEarnedBadges(talentA);
  assert.equal(earnedAfterVerify.badges.length, 1);
  assert.equal(earnedAfterVerify.badges[0].badge.slug, 'verified-achievement');

  // Visibility toggle on verified achievement preserves VERIFIED
  const madePublic = await achievementsService.updateVisibility(talentA, created.achievement.id, {
    visibility: ProfileVisibility.PUBLIC,
  });
  assert.equal(madePublic.achievement.verificationStatus, AchievementVerificationStatus.VERIFIED);
  assert.equal(madePublic.achievement.visibility, ProfileVisibility.PUBLIC);

  // Editing substantive claim fields on VERIFIED achievement resets verificationStatus -> UNVERIFIED + logs audit
  const tamperedEdit = await achievementsService.updateAchievement(
    talentA,
    created.achievement.id,
    {
      title: 'Changed Title After Approval',
    },
  );
  assert.equal(
    tamperedEdit.achievement.verificationStatus,
    AchievementVerificationStatus.UNVERIFIED,
  );
  assert.equal(tamperedEdit.achievement.verifiedAt, null);
  assert.ok(auditLogs.some((log) => log.action === 'RESET_TO_UNVERIFIED'));

  // Re-submit & reject flow stores rejection reason cleanly
  await achievementsService.submitForVerification(talentA, created.achievement.id);
  const rejected = await achievementsService.verifyAchievement(mod1, created.achievement.id, {
    decision: 'REJECTED',
    rejectionReason: 'Document title does not match certificate text.',
  });
  assert.equal(rejected.achievement.verificationStatus, AchievementVerificationStatus.REJECTED);
  assert.equal(
    rejected.achievement.rejectionReason,
    'Document title does not match certificate text.',
  );

  // Shared media deletion protection: avatar-linked achievement preserves avatar asset
  const avatarAch = await achievementsService.createAchievement(talentA, {
    title: 'Shared Avatar Media Claim',
    achievementType: AchievementType.AWARD,
    issuingOrganization: 'Studio',
    issueDate: '2025-06-01',
    supportingMediaAssetId: 'asset_shared_avatar',
  });
  const delAvatarAch = await achievementsService.deleteAchievement(
    talentA,
    avatarAch.achievement.id,
  );
  assert.equal(delAvatarAch.mediaDeleted, false);
  assert.equal(mediaAssets.get('asset_shared_avatar').status, MediaProcessingStatus.READY);

  // Deleting unreferenced achievement media cleans up Cloudinary + DB record
  const delUnref = await achievementsService.deleteAchievement(talentA, created.achievement.id);
  assert.equal(delUnref.mediaDeleted, true);
  assert.equal(mediaAssets.get('asset_cert_a').status, MediaProcessingStatus.DELETED);
  assert.deepEqual(deletedRemoteAssets, ['talent-hunt/general/user_talent_a/cert1']);
});

test('BadgesService enforces official-only issuance, blocks unverified claim linking, and prevents duplicates', async () => {
  const { achievementsService, badgesService } = createRecognitionHarness();
  const talentA = makeSessionUser('user_talent_a', [UserRole.TALENT]);
  const admin1 = makeSessionUser('user_admin_1', [UserRole.ADMIN]);

  const unverifiedClaim = await achievementsService.createAchievement(talentA, {
    title: 'Unverified Claim',
    achievementType: AchievementType.COMPETITION_WINNER,
    issuingOrganization: 'Local Event',
    issueDate: '2025-07-01',
  });

  // Self-award rejected even by admin
  await assert.rejects(
    () =>
      badgesService.awardBadge(admin1, {
        userId: admin1.id,
        badgeSlug: 'competition-winner',
      }),
    ForbiddenException,
  );

  // Linking official badge to UNVERIFIED claim rejected
  await assert.rejects(
    () =>
      badgesService.awardBadge(admin1, {
        userId: talentA.id,
        badgeSlug: 'competition-winner',
        relatedAchievementId: unverifiedClaim.achievement.id,
      }),
    BadRequestException,
  );

  // Award singleton badge once succeeds; second attempt fails with 409 ConflictException
  const awarded = await badgesService.awardBadge(admin1, {
    userId: talentA.id,
    badgeSlug: 'competition-winner',
    awardReason: 'Official Arena Winner',
  });
  assert.equal(awarded.award.badge.slug, 'competition-winner');

  await assert.rejects(
    () =>
      badgesService.awardBadge(admin1, {
        userId: talentA.id,
        badgeSlug: 'competition-winner',
      }),
    ConflictException,
  );

  const dtoValidated = await pipe.transform(
    { userId: 'user_talent_a', badgeSlug: 'competition-winner' },
    { type: 'body', metatype: AwardBadgeDto },
  );
  assert.equal(dtoValidated.badgeSlug, 'competition-winner');
});
