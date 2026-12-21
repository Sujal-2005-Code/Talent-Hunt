import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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
  CompetitionAuditAction,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionTeamMemberRole,
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  OnboardingProgressState,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { CompetitionEligibilityService } from '../dist/competitions/competition-eligibility.service.js';
import { CompetitionsAdminController } from '../dist/competitions/competitions-admin.controller.js';
import { CompetitionsAdminService } from '../dist/competitions/competitions-admin.service.js';
import { CompetitionsRegistrationService } from '../dist/competitions/competitions-registration.service.js';
import { CompetitionsTeamsService } from '../dist/competitions/competitions-teams.service.js';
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

test('Live PostgreSQL Competition cancellation transitions REGISTERED participations, preserves history/team status, rolls back on audit failure, and serializes with concurrent registrations', async () => {
  const prisma = new PrismaClient();
  await prisma.$connect();

  const adminService = new CompetitionsAdminService(prisma);
  const eligibilityService = new CompetitionEligibilityService(prisma);
  const regService = new CompetitionsRegistrationService(prisma, eligibilityService);
  const teamsService = new CompetitionsTeamsService(prisma, eligibilityService);

  const runId = crypto.randomBytes(4).toString('hex');
  const adminId = `cc_admin_${runId}`;
  const adminUser = makeAuthUser(adminId, [UserRole.ADMIN]);
  const talentIds = Array.from({ length: 8 }, (_, i) => `cc_t${i}_${runId}`);
  const [t0, t1, t2, t3, t4, t5, t6, t7] = talentIds;
  const createdCompIds = [];

  const regStart = new Date('2028-10-01T10:00:00.000Z');
  const regEnd = new Date('2028-10-08T10:00:00.000Z');
  const insideWindow = new Date(regStart.getTime() + 60_000);
  const timeline = {
    registrationStart: regStart.toISOString(),
    registrationEnd: regEnd.toISOString(),
    competitionStart: new Date('2028-10-02T10:00:00.000Z').toISOString(),
    submissionEnd: new Date('2028-10-15T10:00:00.000Z').toISOString(),
    judgingStart: new Date('2028-10-16T10:00:00.000Z').toISOString(),
    judgingEnd: new Date('2028-10-20T10:00:00.000Z').toISOString(),
    competitionEnd: new Date('2028-10-21T10:00:00.000Z').toISOString(),
  };

  try {
    const talentRole = await prisma.role.upsert({
      where: { name: UserRole.TALENT },
      update: {},
      create: { name: UserRole.TALENT, description: 'Talent role', isSystem: true },
    });

    await prisma.user.create({
      data: {
        id: adminId,
        fullName: 'Cancel Admin',
        email: `${adminId}@example.test`,
        passwordHash: 'hash',
        role: UserRole.ADMIN,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });

    for (const tid of talentIds) {
      await prisma.user.create({
        data: {
          id: tid,
          fullName: `Talent ${tid}`,
          email: `${tid}@example.test`,
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
          userRoles: { create: [{ roleId: talentRole.id }] },
          userProfile: {
            create: {
              username: tid.slice(0, 30),
              displayName: `Display ${tid}`,
              commonStatus: OnboardingProgressState.COMPLETED,
            },
          },
          talentProfile: {
            create: { onboardingStatus: OnboardingProgressState.COMPLETED },
          },
        },
      });
    }

    // A + B + C: Individual + Team REGISTERED, plus DISQUALIFIED, WITHDRAWN, and pre-CANCELLED
    const compMainSlug = `cc-main-${runId}`;
    const { competition: compMain } = await adminService.createCompetition(adminUser, {
      title: `Cancel Main ${runId}`,
      slug: compMainSlug,
      description: 'Cancellation consistency test',
      rules: 'Rules',
      participationMode: CompetitionParticipationMode.BOTH,
      minTeamSize: 2,
      maxTeamSize: 4,
      ...timeline,
    });
    createdCompIds.push(compMain.id);
    await adminService.publishCompetition(adminUser, compMain.id);

    const indivReg = await regService.registerIndividual(
      makeAuthUser(t0, [UserRole.TALENT]),
      compMainSlug,
      insideWindow,
    );

    const { team: regTeam } = await teamsService.createTeam(
      makeAuthUser(t1, [UserRole.TALENT]),
      compMainSlug,
      { name: `Cancel Team ${runId}` },
      insideWindow,
    );
    await teamsService.inviteMember(
      makeAuthUser(t1, [UserRole.TALENT]),
      compMainSlug,
      regTeam.id,
      { username: t2.slice(0, 30) },
      insideWindow,
    );
    await teamsService.acceptInvite(
      makeAuthUser(t2, [UserRole.TALENT]),
      compMainSlug,
      regTeam.id,
      insideWindow,
    );
    const teamRegResult = await teamsService.registerTeam(
      makeAuthUser(t1, [UserRole.TALENT]),
      compMainSlug,
      regTeam.id,
      insideWindow,
    );

    // Historical statuses to preserve
    const disqReg = await prisma.competitionRegistration.create({
      data: {
        competitionId: compMain.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: t3,
        status: CompetitionRegistrationStatus.DISQUALIFIED,
      },
    });
    const withdrawnReg = await prisma.competitionRegistration.create({
      data: {
        competitionId: compMain.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: t4,
        status: CompetitionRegistrationStatus.WITHDRAWN,
        withdrawnAt: insideWindow,
      },
    });
    const preCancelledReg = await prisma.competitionRegistration.create({
      data: {
        competitionId: compMain.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: t5,
        status: CompetitionRegistrationStatus.CANCELLED,
      },
    });

    // D: Audit failure rolls back both Competition and Registration updates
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
                        throw new Error('Simulated cancel audit failure');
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
    const rollbackAdminService = new CompetitionsAdminService(brokenAuditPrisma);
    await assert.rejects(
      () =>
        rollbackAdminService.cancelCompetition(adminUser, compMain.id, {
          reason: 'Rollback test reason',
        }),
      { message: 'Simulated cancel audit failure' },
    );

    const compAfterRollback = await prisma.competition.findUniqueOrThrow({
      where: { id: compMain.id },
      select: { status: true },
    });
    assert.equal(compAfterRollback.status, CompetitionStatus.PUBLISHED);
    const indivAfterRollback = await prisma.competitionRegistration.findUniqueOrThrow({
      where: { id: indivReg.registration.id },
      select: { status: true },
    });
    assert.equal(indivAfterRollback.status, CompetitionRegistrationStatus.REGISTERED);

    // Execute real cancellation
    const { competition: cancelledMain } = await adminService.cancelCompetition(
      adminUser,
      compMain.id,
      { reason: 'Event postponed indefinitely' },
    );
    assert.equal(cancelledMain.status, CompetitionStatus.CANCELLED);
    assert.equal(cancelledMain.auditLogs?.[0].action, CompetitionAuditAction.CANCELLED);
    assert.equal(cancelledMain.auditLogs?.[0].metadata?.cancelledRegistrationCount, 2);

    const [indivAfter, teamRegAfter, teamAfter, disqAfter, withdrawnAfter, preCancelledAfter] =
      await Promise.all([
        prisma.competitionRegistration.findUniqueOrThrow({
          where: { id: indivReg.registration.id },
        }),
        prisma.competitionRegistration.findUniqueOrThrow({
          where: { id: teamRegResult.registration.id },
        }),
        prisma.competitionTeam.findUniqueOrThrow({ where: { id: regTeam.id } }),
        prisma.competitionRegistration.findUniqueOrThrow({ where: { id: disqReg.id } }),
        prisma.competitionRegistration.findUniqueOrThrow({ where: { id: withdrawnReg.id } }),
        prisma.competitionRegistration.findUniqueOrThrow({ where: { id: preCancelledReg.id } }),
      ]);

    assert.equal(indivAfter.status, CompetitionRegistrationStatus.CANCELLED);
    assert.equal(teamRegAfter.status, CompetitionRegistrationStatus.CANCELLED);
    assert.equal(teamAfter.status, CompetitionTeamStatus.REGISTERED);
    assert.equal(disqAfter.status, CompetitionRegistrationStatus.DISQUALIFIED);
    assert.equal(withdrawnAfter.status, CompetitionRegistrationStatus.WITHDRAWN);
    assert.equal(preCancelledAfter.status, CompetitionRegistrationStatus.CANCELLED);

    // E: Individual registration racing with cancellation
    const compRaceIndivSlug = `cc-race-ind-${runId}`;
    const { competition: compRaceIndiv } = await adminService.createCompetition(adminUser, {
      title: `Cancel Race Indiv ${runId}`,
      slug: compRaceIndivSlug,
      description: 'Race test individual',
      rules: 'Rules',
      participationMode: CompetitionParticipationMode.INDIVIDUAL,
      ...timeline,
    });
    createdCompIds.push(compRaceIndiv.id);
    await adminService.publishCompetition(adminUser, compRaceIndiv.id);

    const indivRace = await Promise.allSettled([
      regService.registerIndividual(
        makeAuthUser(t6, [UserRole.TALENT]),
        compRaceIndivSlug,
        insideWindow,
      ),
      adminService.cancelCompetition(adminUser, compRaceIndiv.id, {
        reason: 'Concurrent individual cancel race',
      }),
    ]);
    assert.equal(indivRace[1].status, 'fulfilled');
    const remainingActiveIndiv = await prisma.competitionRegistration.count({
      where: {
        competitionId: compRaceIndiv.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    assert.equal(remainingActiveIndiv, 0);

    // F: Team registration racing with cancellation
    const compRaceTeamSlug = `cc-race-team-${runId}`;
    const { competition: compRaceTeam } = await adminService.createCompetition(adminUser, {
      title: `Cancel Race Team ${runId}`,
      slug: compRaceTeamSlug,
      description: 'Race test team',
      rules: 'Rules',
      participationMode: CompetitionParticipationMode.TEAM,
      minTeamSize: 2,
      maxTeamSize: 4,
      ...timeline,
    });
    createdCompIds.push(compRaceTeam.id);
    await adminService.publishCompetition(adminUser, compRaceTeam.id);

    const { team: raceTeam } = await teamsService.createTeam(
      makeAuthUser(t6, [UserRole.TALENT]),
      compRaceTeamSlug,
      { name: `Race Team ${runId}` },
      insideWindow,
    );
    await teamsService.inviteMember(
      makeAuthUser(t6, [UserRole.TALENT]),
      compRaceTeamSlug,
      raceTeam.id,
      { username: t7.slice(0, 30) },
      insideWindow,
    );
    await teamsService.acceptInvite(
      makeAuthUser(t7, [UserRole.TALENT]),
      compRaceTeamSlug,
      raceTeam.id,
      insideWindow,
    );

    const teamRace = await Promise.allSettled([
      teamsService.registerTeam(
        makeAuthUser(t6, [UserRole.TALENT]),
        compRaceTeamSlug,
        raceTeam.id,
        insideWindow,
      ),
      adminService.cancelCompetition(adminUser, compRaceTeam.id, {
        reason: 'Concurrent team cancel race',
      }),
    ]);
    assert.equal(teamRace[1].status, 'fulfilled');
    const remainingActiveTeam = await prisma.competitionRegistration.count({
      where: {
        competitionId: compRaceTeam.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    assert.equal(remainingActiveTeam, 0);

    // G: Deterministic Scenario A (Registration first) & Scenario B (Cancellation first)
    // Scenario A1: Individual registration first -> cancellation -> CANCELLED in DB, 0 REGISTERED
    const compDetIndASlug = `cc-det-ind-a-${runId}`;
    const { competition: compDetIndA } = await adminService.createCompetition(adminUser, {
      title: `Det Indiv A ${runId}`,
      slug: compDetIndASlug,
      description: 'Deterministic individual registration-first',
      rules: 'Rules',
      participationMode: CompetitionParticipationMode.INDIVIDUAL,
      ...timeline,
    });
    createdCompIds.push(compDetIndA.id);
    await adminService.publishCompetition(adminUser, compDetIndA.id);

    const detIndReg = await regService.registerIndividual(
      makeAuthUser(t6, [UserRole.TALENT]),
      compDetIndASlug,
      insideWindow,
    );
    await adminService.cancelCompetition(adminUser, compDetIndA.id, {
      reason: 'Deterministic registration-first individual cancel',
    });
    const detIndRow = await prisma.competitionRegistration.findUniqueOrThrow({
      where: { id: detIndReg.registration.id },
      select: { status: true },
    });
    assert.equal(detIndRow.status, CompetitionRegistrationStatus.CANCELLED);
    assert.equal(
      await prisma.competitionRegistration.count({
        where: { competitionId: compDetIndA.id, status: CompetitionRegistrationStatus.REGISTERED },
      }),
      0,
    );

    // Scenario A2: Team registration first -> cancellation -> CANCELLED registration, team status unchanged
    const compDetTeamASlug = `cc-det-tm-a-${runId}`;
    const { competition: compDetTeamA } = await adminService.createCompetition(adminUser, {
      title: `Det Team A ${runId}`,
      slug: compDetTeamASlug,
      description: 'Deterministic team registration-first',
      rules: 'Rules',
      participationMode: CompetitionParticipationMode.TEAM,
      minTeamSize: 2,
      maxTeamSize: 4,
      ...timeline,
    });
    createdCompIds.push(compDetTeamA.id);
    await adminService.publishCompetition(adminUser, compDetTeamA.id);

    const { team: detTeamA } = await teamsService.createTeam(
      makeAuthUser(t6, [UserRole.TALENT]),
      compDetTeamASlug,
      { name: `Det Team A ${runId}` },
      insideWindow,
    );
    await teamsService.inviteMember(
      makeAuthUser(t6, [UserRole.TALENT]),
      compDetTeamASlug,
      detTeamA.id,
      { username: t7.slice(0, 30) },
      insideWindow,
    );
    await teamsService.acceptInvite(
      makeAuthUser(t7, [UserRole.TALENT]),
      compDetTeamASlug,
      detTeamA.id,
      insideWindow,
    );
    const detTeamReg = await teamsService.registerTeam(
      makeAuthUser(t6, [UserRole.TALENT]),
      compDetTeamASlug,
      detTeamA.id,
      insideWindow,
    );
    await adminService.cancelCompetition(adminUser, compDetTeamA.id, {
      reason: 'Deterministic registration-first team cancel',
    });

    const [detTeamRegRow, detTeamRow] = await Promise.all([
      prisma.competitionRegistration.findUniqueOrThrow({
        where: { id: detTeamReg.registration.id },
        select: { status: true },
      }),
      prisma.competitionTeam.findUniqueOrThrow({
        where: { id: detTeamA.id },
        select: { status: true },
      }),
    ]);
    assert.equal(detTeamRegRow.status, CompetitionRegistrationStatus.CANCELLED);
    assert.equal(detTeamRow.status, CompetitionTeamStatus.REGISTERED);
    assert.equal(
      await prisma.competitionRegistration.count({
        where: { competitionId: compDetTeamA.id, status: CompetitionRegistrationStatus.REGISTERED },
      }),
      0,
    );

    // Scenario B1: Cancellation first -> individual registration rejected (NotFoundException / 404), 0 REGISTERED
    const compDetIndBSlug = `cc-det-ind-b-${runId}`;
    const { competition: compDetIndB } = await adminService.createCompetition(adminUser, {
      title: `Det Indiv B ${runId}`,
      slug: compDetIndBSlug,
      description: 'Deterministic individual cancellation-first',
      rules: 'Rules',
      participationMode: CompetitionParticipationMode.INDIVIDUAL,
      ...timeline,
    });
    createdCompIds.push(compDetIndB.id);
    await adminService.publishCompetition(adminUser, compDetIndB.id);
    await adminService.cancelCompetition(adminUser, compDetIndB.id, {
      reason: 'Deterministic cancellation-first individual',
    });
    await assert.rejects(
      () =>
        regService.registerIndividual(
          makeAuthUser(t6, [UserRole.TALENT]),
          compDetIndBSlug,
          insideWindow,
        ),
      NotFoundException,
    );
    assert.equal(
      await prisma.competitionRegistration.count({
        where: { competitionId: compDetIndB.id, status: CompetitionRegistrationStatus.REGISTERED },
      }),
      0,
    );

    // Scenario B2: Cancellation first -> team registration rejected (NotFoundException / 404), 0 REGISTERED
    const compDetTeamBSlug = `cc-det-tm-b-${runId}`;
    const { competition: compDetTeamB } = await adminService.createCompetition(adminUser, {
      title: `Det Team B ${runId}`,
      slug: compDetTeamBSlug,
      description: 'Deterministic team cancellation-first',
      rules: 'Rules',
      participationMode: CompetitionParticipationMode.TEAM,
      minTeamSize: 2,
      maxTeamSize: 4,
      ...timeline,
    });
    createdCompIds.push(compDetTeamB.id);
    await adminService.publishCompetition(adminUser, compDetTeamB.id);

    const { team: detTeamB } = await teamsService.createTeam(
      makeAuthUser(t6, [UserRole.TALENT]),
      compDetTeamBSlug,
      { name: `Det Team B ${runId}` },
      insideWindow,
    );
    await teamsService.inviteMember(
      makeAuthUser(t6, [UserRole.TALENT]),
      compDetTeamBSlug,
      detTeamB.id,
      { username: t7.slice(0, 30) },
      insideWindow,
    );
    await teamsService.acceptInvite(
      makeAuthUser(t7, [UserRole.TALENT]),
      compDetTeamBSlug,
      detTeamB.id,
      insideWindow,
    );

    await adminService.cancelCompetition(adminUser, compDetTeamB.id, {
      reason: 'Deterministic cancellation-first team',
    });
    await assert.rejects(
      () =>
        teamsService.registerTeam(
          makeAuthUser(t6, [UserRole.TALENT]),
          compDetTeamBSlug,
          detTeamB.id,
          insideWindow,
        ),
      NotFoundException,
    );
    const detTeamBRow = await prisma.competitionTeam.findUniqueOrThrow({
      where: { id: detTeamB.id },
      select: { status: true },
    });
    assert.equal(detTeamBRow.status, CompetitionTeamStatus.FORMING);
    assert.equal(
      await prisma.competitionRegistration.count({
        where: { competitionId: compDetTeamB.id, status: CompetitionRegistrationStatus.REGISTERED },
      }),
      0,
    );
  } finally {
    if (createdCompIds.length > 0) {
      await prisma.competitionRegistration.deleteMany({
        where: { competitionId: { in: createdCompIds } },
      });
      await prisma.competition.deleteMany({
        where: { id: { in: createdCompIds } },
      });
    }
    await prisma.user.deleteMany({
      where: { id: { in: [adminId, ...talentIds] } },
    });
    await prisma.$disconnect();
  }
});
