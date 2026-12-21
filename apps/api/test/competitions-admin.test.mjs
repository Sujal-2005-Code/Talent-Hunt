import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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
  CompetitionAuditAction,
  CompetitionParticipationMode,
  CompetitionStatus,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { CompetitionsAdminController } from '../dist/competitions/competitions-admin.controller.js';
import { CompetitionsAdminService } from '../dist/competitions/competitions-admin.service.js';
import { CancelCompetitionDto } from '../dist/competitions/dto/cancel-competition.dto.js';
import { CreateCompetitionDto } from '../dist/competitions/dto/create-competition.dto.js';
import { UpdateCompetitionDto } from '../dist/competitions/dto/update-competition.dto.js';
import { resolvePermissionsForRoles } from '../dist/rbac/rbac.catalog.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

function makeAuthUser(id, roles, extraPermissions = []) {
  const permissions = Array.from(
    new Set([...resolvePermissionsForRoles(roles), ...extraPermissions]),
  );
  return {
    id,
    fullName: `Test User ${id}`,
    email: `${id}@example.test`,
    role: roles[0],
    roles,
    permissions,
    status: 'ACTIVE',
    emailVerified: true,
    sessionId: `sess_${id}`,
  };
}

function buildValidTimeline(offsetDays = 1) {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  return {
    registrationStart: new Date(now + offsetDays * day).toISOString(),
    registrationEnd: new Date(now + (offsetDays + 7) * day).toISOString(),
    competitionStart: new Date(now + (offsetDays + 2) * day).toISOString(),
    submissionEnd: new Date(now + (offsetDays + 14) * day).toISOString(),
    judgingStart: new Date(now + (offsetDays + 15) * day).toISOString(),
    judgingEnd: new Date(now + (offsetDays + 20) * day).toISOString(),
    competitionEnd: new Date(now + (offsetDays + 21) * day).toISOString(),
  };
}

test('RBAC guard enforces ADMIN/SUPER_ADMIN and competition:manage permissions', () => {
  const reflector = new Reflector();
  const rbacService = new RbacService({});
  const guard = new RbacGuard(reflector, rbacService);

  const makeContext = (authUser, handler) => ({
    getHandler: () => handler,
    getClass: () => CompetitionsAdminController,
    switchToHttp: () => ({
      getRequest: () => ({ authUser }),
    }),
  });

  const handler = CompetitionsAdminController.prototype.createCompetition;

  assert.throws(() => guard.canActivate(makeContext(undefined, handler)), UnauthorizedException);

  for (const role of [UserRole.TALENT, UserRole.RECRUITER, UserRole.JUDGE, UserRole.MODERATOR]) {
    assert.throws(
      () => guard.canActivate(makeContext(makeAuthUser(`u_${role}`, [role]), handler)),
      ForbiddenException,
    );
  }

  assert.equal(
    guard.canActivate(makeContext(makeAuthUser('u_admin', [UserRole.ADMIN]), handler)),
    true,
  );
  assert.equal(
    guard.canActivate(makeContext(makeAuthUser('u_super', [UserRole.SUPER_ADMIN]), handler)),
    true,
  );
});

test('ValidationPipe rejects protected-field mass assignment and invalid cancellation reasons', async () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  const basePayload = {
    title: 'National Coding Sprint',
    description: 'Build a real-world solution in 48 hours.',
    rules: 'Original work only.',
    ...buildValidTimeline(),
  };

  for (const protectedField of [
    { status: 'PUBLISHED' },
    { publishedAt: new Date().toISOString() },
    { cancelledAt: new Date().toISOString() },
    { archivedAt: new Date().toISOString() },
    { createdById: 'attacker_id' },
  ]) {
    await assert.rejects(
      () =>
        pipe.transform(
          { ...basePayload, ...protectedField },
          { type: 'body', metatype: CreateCompetitionDto },
        ),
      BadRequestException,
    );
  }

  await assert.rejects(
    () =>
      pipe.transform(
        { title: 'Updated', status: 'PUBLISHED' },
        { type: 'body', metatype: UpdateCompetitionDto },
      ),
    BadRequestException,
  );

  await assert.rejects(
    () => pipe.transform({ reason: '   ' }, { type: 'body', metatype: CancelCompetitionDto }),
    BadRequestException,
  );
  await assert.rejects(
    () => pipe.transform({ reason: 'abc' }, { type: 'body', metatype: CancelCompetitionDto }),
    BadRequestException,
  );
});

test('Live PostgreSQL Competition Administration lifecycle, ownership, validation, audit, and concurrency', async () => {
  const prisma = new PrismaClient();
  await prisma.$connect();

  const service = new CompetitionsAdminService(prisma);
  const runId = crypto.randomBytes(4).toString('hex');

  const admin1Id = `comp_admin1_${runId}`;
  const admin2Id = `comp_admin2_${runId}`;
  const superAdminId = `comp_super_${runId}`;

  const admin1 = makeAuthUser(admin1Id, [UserRole.ADMIN]);
  const admin2 = makeAuthUser(admin2Id, [UserRole.ADMIN]);
  const superAdmin = makeAuthUser(superAdminId, [UserRole.SUPER_ADMIN]);

  const createdCompetitionIds = [];
  let categoryId;
  let inactiveCategoryId;
  let skill1Id;
  let skill2Id;
  let inactiveSkillId;
  let readyBannerId;
  let pendingBannerId;
  let videoAssetId;
  let otherOwnerBannerId;

  try {
    await prisma.user.createMany({
      data: [
        {
          id: admin1Id,
          fullName: 'Competition Admin One',
          email: `${admin1Id}@example.test`,
          passwordHash: 'hash_placeholder',
          role: UserRole.ADMIN,
          status: 'ACTIVE',
          emailVerified: true,
        },
        {
          id: admin2Id,
          fullName: 'Competition Admin Two',
          email: `${admin2Id}@example.test`,
          passwordHash: 'hash_placeholder',
          role: UserRole.ADMIN,
          status: 'ACTIVE',
          emailVerified: true,
        },
        {
          id: superAdminId,
          fullName: 'Competition Super Admin',
          email: `${superAdminId}@example.test`,
          passwordHash: 'hash_placeholder',
          role: UserRole.SUPER_ADMIN,
          status: 'ACTIVE',
          emailVerified: true,
        },
      ],
    });

    const activeCategory = await prisma.talentCategory.create({
      data: {
        slug: `comp-cat-${runId}`,
        name: `Comp Category ${runId}`,
        isActive: true,
      },
    });
    categoryId = activeCategory.id;

    const inactiveCat = await prisma.talentCategory.create({
      data: {
        slug: `comp-cat-inactive-${runId}`,
        name: `Inactive Category ${runId}`,
        isActive: false,
      },
    });
    inactiveCategoryId = inactiveCat.id;

    const skill1 = await prisma.skill.create({
      data: {
        slug: `comp-skill1-${runId}`,
        name: `Skill One ${runId}`,
        categoryId,
        isActive: true,
      },
    });
    skill1Id = skill1.id;

    const skill2 = await prisma.skill.create({
      data: {
        slug: `comp-skill2-${runId}`,
        name: `Skill Two ${runId}`,
        categoryId,
        isActive: true,
      },
    });
    skill2Id = skill2.id;

    const inactiveSkill = await prisma.skill.create({
      data: {
        slug: `comp-skill-inactive-${runId}`,
        name: `Inactive Skill ${runId}`,
        categoryId,
        isActive: false,
      },
    });
    inactiveSkillId = inactiveSkill.id;

    const readyBanner = await prisma.mediaAsset.create({
      data: {
        ownerId: admin1Id,
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.GENERAL_TALENT,
        provider: 'cloudinary',
        providerAssetId: `banner_ready_${runId}`,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/banner_${runId}.jpg`,
        mimeType: 'image/jpeg',
        sizeBytes: 102400,
        status: MediaProcessingStatus.READY,
      },
    });
    readyBannerId = readyBanner.id;

    const pendingBanner = await prisma.mediaAsset.create({
      data: {
        ownerId: admin1Id,
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.GENERAL_TALENT,
        provider: 'cloudinary',
        providerAssetId: `banner_pending_${runId}`,
        mimeType: 'image/jpeg',
        sizeBytes: 102400,
        status: MediaProcessingStatus.PENDING,
      },
    });
    pendingBannerId = pendingBanner.id;

    const videoAsset = await prisma.mediaAsset.create({
      data: {
        ownerId: admin1Id,
        resourceType: MediaResourceType.VIDEO,
        category: MediaCategory.PORTFOLIO_VIDEO,
        provider: 'cloudinary',
        providerAssetId: `banner_video_${runId}`,
        secureUrl: `https://res.cloudinary.com/demo/video/upload/vid_${runId}.mp4`,
        mimeType: 'video/mp4',
        sizeBytes: 204800,
        status: MediaProcessingStatus.READY,
      },
    });
    videoAssetId = videoAsset.id;

    const otherBanner = await prisma.mediaAsset.create({
      data: {
        ownerId: admin2Id,
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.GENERAL_TALENT,
        provider: 'cloudinary',
        providerAssetId: `banner_other_${runId}`,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/other_${runId}.jpg`,
        mimeType: 'image/jpeg',
        sizeBytes: 102400,
        status: MediaProcessingStatus.READY,
      },
    });
    otherOwnerBannerId = otherBanner.id;

    const timeline = buildValidTimeline(2);

    // 1. Validation rejections on create
    await assert.rejects(
      () =>
        service.createCompetition(admin1, {
          title: 'Invalid Category',
          description: 'Desc',
          rules: 'Rules',
          categoryId: inactiveCategoryId,
          ...timeline,
        }),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        service.createCompetition(admin1, {
          title: 'Invalid Skill',
          description: 'Desc',
          rules: 'Rules',
          eligibleSkillIds: [skill1Id, inactiveSkillId],
          ...timeline,
        }),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        service.createCompetition(admin1, {
          title: 'Pending Banner',
          description: 'Desc',
          rules: 'Rules',
          bannerMediaId: pendingBannerId,
          ...timeline,
        }),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        service.createCompetition(admin1, {
          title: 'Video Banner',
          description: 'Desc',
          rules: 'Rules',
          bannerMediaId: videoAssetId,
          ...timeline,
        }),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        service.createCompetition(admin1, {
          title: 'Unowned Banner',
          description: 'Desc',
          rules: 'Rules',
          bannerMediaId: otherOwnerBannerId,
          ...timeline,
        }),
      ForbiddenException,
    );

    await assert.rejects(
      () =>
        service.createCompetition(admin1, {
          title: 'Bad Team Size Individual',
          description: 'Desc',
          rules: 'Rules',
          participationMode: CompetitionParticipationMode.INDIVIDUAL,
          minTeamSize: 1,
          maxTeamSize: 3,
          ...timeline,
        }),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        service.createCompetition(admin1, {
          title: 'Bad Team Size Team',
          description: 'Desc',
          rules: 'Rules',
          participationMode: CompetitionParticipationMode.TEAM,
          minTeamSize: 1,
          maxTeamSize: 1,
          ...timeline,
        }),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        service.createCompetition(admin1, {
          title: 'Bad Timeline',
          description: 'Desc',
          rules: 'Rules',
          ...timeline,
          registrationEnd: timeline.registrationStart,
        }),
      BadRequestException,
    );

    // 2. Successful draft creation with audit log
    const explicitSlug = `arena-design-${runId}`;
    const { competition: draft1 } = await service.createCompetition(admin1, {
      title: `Arena Design Challenge ${runId}`,
      slug: explicitSlug,
      description: 'Showcase original digital design work.',
      rules: 'Must be original.',
      categoryId,
      bannerMediaId: readyBannerId,
      eligibleSkillIds: [skill1Id, skill2Id],
      participationMode: CompetitionParticipationMode.TEAM,
      minTeamSize: 2,
      maxTeamSize: 4,
      maxParticipants: 100,
      ...timeline,
    });
    createdCompetitionIds.push(draft1.id);

    assert.equal(draft1.status, CompetitionStatus.DRAFT);
    assert.equal(draft1.createdBy.id, admin1Id);
    assert.equal(draft1.slug, explicitSlug);
    assert.equal(draft1.eligibleSkills.length, 2);
    assert.equal(draft1.auditLogs?.length, 1);
    assert.equal(draft1.auditLogs?.[0].action, CompetitionAuditAction.CREATED);
    assert.equal(draft1.auditLogs?.[0].newStatus, CompetitionStatus.DRAFT);

    // 3. Duplicate slug rejection
    await assert.rejects(
      () =>
        service.createCompetition(admin1, {
          title: 'Duplicate Slug Attempt',
          slug: explicitSlug,
          description: 'Desc',
          rules: 'Rules',
          ...timeline,
        }),
      ConflictException,
    );

    // 4. Retrieval, listing, and ownership / IDOR checks
    const admin1List = await service.listAdminCompetitions(admin1, {
      status: CompetitionStatus.DRAFT,
      category: categoryId,
      search: runId,
    });
    assert.equal(
      admin1List.competitions.some((c) => c.id === draft1.id),
      true,
    );

    const admin2List = await service.listAdminCompetitions(admin2, { search: runId });
    assert.equal(
      admin2List.competitions.some((c) => c.id === draft1.id),
      false,
    );

    await assert.rejects(
      () => service.getAdminCompetitionById(admin2, draft1.id),
      ForbiddenException,
    );
    await assert.rejects(
      () => service.updateDraftCompetition(admin2, draft1.id, { title: 'Hijacked' }),
      ForbiddenException,
    );
    await assert.rejects(() => service.publishCompetition(admin2, draft1.id), ForbiddenException);

    // SUPER_ADMIN with competition:manage_all can access and update
    const { competition: updatedDraft } = await service.updateDraftCompetition(
      superAdmin,
      draft1.id,
      {
        title: `Arena Design Finals ${runId}`,
        eligibleSkillIds: [skill1Id],
        maxParticipants: 150,
      },
    );
    assert.equal(updatedDraft.title, `Arena Design Finals ${runId}`);
    assert.equal(updatedDraft.eligibleSkills.length, 1);
    assert.equal(updatedDraft.maxParticipants, 150);
    assert.equal(updatedDraft.auditLogs?.[0].action, CompetitionAuditAction.UPDATED);

    // 5. Cannot cancel a DRAFT competition
    await assert.rejects(
      () => service.cancelCompetition(admin1, draft1.id, { reason: 'Not published yet' }),
      ConflictException,
    );

    // 6. Publishing an incomplete competition fails
    const { competition: incompleteDraft } = await service.createCompetition(admin1, {
      title: `Incomplete Draft ${runId}`,
      description: 'Valid description',
      rules: 'Valid rules',
      ...timeline,
    });
    createdCompetitionIds.push(incompleteDraft.id);

    await prisma.competition.update({
      where: { id: incompleteDraft.id },
      data: { rules: '   ' },
    });
    await assert.rejects(
      () => service.publishCompetition(admin1, incompleteDraft.id),
      BadRequestException,
    );

    // 7. Concurrent publish: exactly one succeeds, one fails with ConflictException
    const publishAttempts = await Promise.allSettled([
      service.publishCompetition(admin1, draft1.id),
      service.publishCompetition(superAdmin, draft1.id),
    ]);
    const publishSucceeded = publishAttempts.filter((r) => r.status === 'fulfilled');
    const publishFailed = publishAttempts.filter((r) => r.status === 'rejected');
    assert.equal(publishSucceeded.length, 1);
    assert.equal(publishFailed.length, 1);
    assert.equal(publishFailed[0].reason instanceof ConflictException, true);

    const { competition: publishedComp } = await service.getAdminCompetitionById(admin1, draft1.id);
    assert.equal(publishedComp.status, CompetitionStatus.PUBLISHED);
    assert.ok(publishedComp.publishedAt);
    assert.equal(
      publishedComp.auditLogs?.filter((l) => l.action === CompetitionAuditAction.PUBLISHED).length,
      1,
    );

    // Cannot edit or re-publish a PUBLISHED competition
    await assert.rejects(
      () => service.updateDraftCompetition(admin1, draft1.id, { title: 'Edit after publish' }),
      ConflictException,
    );
    await assert.rejects(() => service.publishCompetition(admin1, draft1.id), ConflictException);

    // 8. Concurrent cancel: exactly one succeeds, one fails with ConflictException
    const cancelAttempts = await Promise.allSettled([
      service.cancelCompetition(admin1, draft1.id, { reason: 'Schedule conflict with finals' }),
      service.cancelCompetition(superAdmin, draft1.id, { reason: 'Duplicate cancel attempt' }),
    ]);
    const cancelSucceeded = cancelAttempts.filter((r) => r.status === 'fulfilled');
    const cancelFailed = cancelAttempts.filter((r) => r.status === 'rejected');
    assert.equal(cancelSucceeded.length, 1);
    assert.equal(cancelFailed.length, 1);
    assert.equal(cancelFailed[0].reason instanceof ConflictException, true);

    // Repeated cancel rejected
    await assert.rejects(
      () => service.cancelCompetition(admin1, draft1.id, { reason: 'Another cancel attempt' }),
      ConflictException,
    );

    // Cannot publish a CANCELLED competition
    await assert.rejects(() => service.publishCompetition(admin1, draft1.id), ConflictException);

    const { competition: cancelledComp } = await service.getAdminCompetitionById(admin1, draft1.id);
    assert.equal(cancelledComp.status, CompetitionStatus.CANCELLED);
    assert.ok(cancelledComp.cancelledAt);
    assert.equal(
      cancelledComp.auditLogs?.filter((l) => l.action === CompetitionAuditAction.CANCELLED).length,
      1,
    );

    // 9. Transaction rollback check: failed audit write rolls back status change
    const { competition: rollbackDraft } = await service.createCompetition(admin1, {
      title: `Rollback Test ${runId}`,
      description: 'Rollback verification.',
      rules: 'Rules.',
      ...timeline,
    });
    createdCompetitionIds.push(rollbackDraft.id);

    const brokenAuditPrisma = new Proxy(prisma, {
      get(target, prop) {
        if (prop === '$transaction') {
          return async (cb) =>
            target.$transaction(async (tx) => {
              const wrappedTx = new Proxy(tx, {
                get(txTarget, txProp) {
                  if (txProp === 'competitionAuditLog') {
                    return {
                      create: async () => {
                        throw new Error('Simulated audit log failure');
                      },
                    };
                  }
                  return txTarget[txProp];
                },
              });
              return cb(wrappedTx);
            });
        }
        return target[prop];
      },
    });

    const rollbackService = new CompetitionsAdminService(brokenAuditPrisma);
    await assert.rejects(() => rollbackService.publishCompetition(admin1, rollbackDraft.id), {
      message: 'Simulated audit log failure',
    });

    const afterRollback = await prisma.competition.findUniqueOrThrow({
      where: { id: rollbackDraft.id },
      select: { status: true, publishedAt: true },
    });
    assert.equal(afterRollback.status, CompetitionStatus.DRAFT);
    assert.equal(afterRollback.publishedAt, null);
  } finally {
    if (createdCompetitionIds.length > 0) {
      await prisma.competition.deleteMany({
        where: { id: { in: createdCompetitionIds } },
      });
    }
    const skillIds = [skill1Id, skill2Id, inactiveSkillId].filter(Boolean);
    if (skillIds.length > 0) {
      await prisma.skill.deleteMany({ where: { id: { in: skillIds } } });
    }
    const catIds = [categoryId, inactiveCategoryId].filter(Boolean);
    if (catIds.length > 0) {
      await prisma.talentCategory.deleteMany({ where: { id: { in: catIds } } });
    }
    const assetIds = [readyBannerId, pendingBannerId, videoAssetId, otherOwnerBannerId].filter(
      Boolean,
    );
    if (assetIds.length > 0) {
      await prisma.mediaAsset.deleteMany({ where: { id: { in: assetIds } } });
    }
    await prisma.user.deleteMany({
      where: { id: { in: [admin1Id, admin2Id, superAdminId] } },
    });
    await prisma.$disconnect();
  }
});
