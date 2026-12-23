import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionAuditAction,
  CompetitionSubmissionStatus,
  CompetitionTeamMemberRole,
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { OriginCsrfGuard } from '../dist/auth/origin-csrf.guard.js';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { CompetitionEligibilityService } from '../dist/competitions/competition-eligibility.service.js';
import { CompetitionsAdminController } from '../dist/competitions/competitions-admin.controller.js';
import { CompetitionsSubmissionsService } from '../dist/competitions/competitions-submissions.service.js';
import { MediaService } from '../dist/media/media.service.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

function loadBaseDatabaseUrl() {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  const envPath = path.resolve(process.cwd(), '.env');
  const content = fs.readFileSync(envPath, 'utf8');
  const line = content.split(/\r?\n/).find((entry) => entry.trim().startsWith('DATABASE_URL='));
  if (!line) {
    throw new Error('DATABASE_URL not found in environment or .env');
  }
  return line
    .slice('DATABASE_URL='.length)
    .trim()
    .replace(/^["']|["']$/g, '');
}

async function createIsolatedDatabase() {
  const baseUrl = new URL(loadBaseDatabaseUrl());
  const adminUrl = new URL(baseUrl.toString());
  adminUrl.pathname = '/postgres';

  const dbName = `talent_hunt_test_617e3_${crypto.randomBytes(4).toString('hex')}`;
  const adminPrisma = new PrismaClient({ datasources: { db: { url: adminUrl.toString() } } });
  await adminPrisma.$connect();
  await adminPrisma.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
  await adminPrisma.$disconnect();

  const testUrl = new URL(baseUrl.toString());
  testUrl.pathname = `/${dbName}`;

  const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  execFileSync(npxCmd, ['prisma', 'migrate', 'deploy'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: testUrl.toString() },
    stdio: 'pipe',
    shell: process.platform === 'win32',
  });

  const prisma = new PrismaClient({ datasources: { db: { url: testUrl.toString() } } });
  await prisma.$connect();

  return {
    prisma,
    async cleanup() {
      await prisma.$disconnect();
      const dropPrisma = new PrismaClient({ datasources: { db: { url: adminUrl.toString() } } });
      await dropPrisma.$connect();
      await dropPrisma.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
      await dropPrisma.$disconnect();
    },
  };
}

function makeGuardContext(handler, request) {
  return {
    getClass: () => CompetitionsAdminController,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({}),
    }),
  };
}

test('CompetitionsAdminController lockCompetitionSubmissions enforces auth, RBAC, CSRF guard, and response envelope', async () => {
  const reflector = new Reflector();
  const sessionGuard = new SessionAuthGuard({
    getCookieConfig: () => ({ cookieName: 'th_session' }),
    validateSession: async () => null,
  });
  const rbacGuard = new RbacGuard(reflector, new RbacService());

  const handler = CompetitionsAdminController.prototype.lockCompetitionSubmissions;
  const guards = Reflect.getMetadata('__guards__', handler) ?? [];
  assert.ok(guards.includes(OriginCsrfGuard));

  await assert.rejects(
    () =>
      sessionGuard.canActivate(
        makeGuardContext(handler, {
          headers: {},
          cookies: {},
        }),
      ),
    UnauthorizedException,
  );

  assert.throws(
    () =>
      rbacGuard.canActivate(
        makeGuardContext(handler, {
          authUser: {
            id: 'talent_1',
            roles: [UserRole.TALENT],
            permissions: ['competition:participate'],
          },
        }),
      ),
    ForbiddenException,
  );

  assert.equal(
    rbacGuard.canActivate(
      makeGuardContext(handler, {
        authUser: {
          id: 'admin_1',
          roles: [UserRole.ADMIN],
          permissions: ['admin:access', 'competition:manage'],
        },
      }),
    ),
    true,
  );

  const expectedSummary = {
    competitionId: 'comp_lock_1',
    lockedCount: 2,
    skippedAlreadyLockedCount: 0,
    unsubmittedDraftCount: 1,
    excludedCount: 1,
    lockedAt: '2026-12-23T12:00:00.000Z',
  };
  const controller = new CompetitionsAdminController(
    {},
    {
      lockCompetitionSubmissionsByAdmin: async () => expectedSummary,
    },
  );
  const res = await controller.lockCompetitionSubmissions(
    { id: 'admin_1', roles: [UserRole.ADMIN], permissions: ['admin:access', 'competition:manage'] },
    'comp_lock_1',
  );
  assert.equal(res.success, true);
  assert.deepEqual(res.data, expectedSummary);
});

test('Competition submission locking service enforces judgingStart boundary, ownership, canonical locking, idempotency, rollback, and concurrency (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();
  try {
    const eligibilityService = new CompetitionEligibilityService(prisma);
    const mediaService = new MediaService(prisma, {
      getStatus: () => ({ enabled: false }),
    });
    const service = new CompetitionsSubmissionsService(prisma, eligibilityService, mediaService);

    await prisma.user.createMany({
      data: [
        {
          id: 'admin_owner',
          fullName: 'Admin Owner',
          email: 'admin-owner@example.test',
          passwordHash: 'hash',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'admin_other',
          fullName: 'Admin Other',
          email: 'admin-other@example.test',
          passwordHash: 'hash',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'super_no_perm',
          fullName: 'Super No Perm',
          email: 'super-noperm@example.test',
          passwordHash: 'hash',
          role: UserRole.SUPER_ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'super_global',
          fullName: 'Super Global',
          email: 'super-global@example.test',
          passwordHash: 'hash',
          role: UserRole.SUPER_ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'talent_solo',
          fullName: 'Talent Solo',
          email: 'talent-solo@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'talent_draft',
          fullName: 'Talent Draft',
          email: 'talent-draft@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'talent_disq',
          fullName: 'Talent Disq',
          email: 'talent-disq@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'talent_withdrawn',
          fullName: 'Talent Withdrawn',
          email: 'talent-withdrawn@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'talent_cancelled',
          fullName: 'Talent Cancelled',
          email: 'talent-cancelled@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'talent_reg_disq',
          fullName: 'Talent Reg Disq',
          email: 'talent-reg-disq@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'team_leader_ok',
          fullName: 'Team Leader Ok',
          email: 'leader-ok@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'team_leader_bad',
          fullName: 'Team Leader Bad',
          email: 'leader-bad@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
      ],
    });

    const ownerAuth = {
      id: 'admin_owner',
      email: 'admin-owner@example.test',
      fullName: 'Admin Owner',
      roles: [UserRole.ADMIN],
      permissions: ['admin:access', 'competition:manage'],
    };
    const otherAdminAuth = {
      id: 'admin_other',
      email: 'admin-other@example.test',
      fullName: 'Admin Other',
      roles: [UserRole.ADMIN],
      permissions: ['admin:access', 'competition:manage'],
    };
    const superNoManageAllAuth = {
      id: 'super_no_perm',
      email: 'super-noperm@example.test',
      fullName: 'Super No Perm',
      roles: [UserRole.SUPER_ADMIN],
      permissions: ['admin:access', 'competition:manage'],
    };
    const superGlobalAuth = {
      id: 'super_global',
      email: 'super-global@example.test',
      fullName: 'Super Global',
      roles: [UserRole.SUPER_ADMIN],
      permissions: ['admin:access', 'competition:manage', 'competition:manage_all'],
    };

    const baseTime = new Date('2026-12-20T12:00:00.000Z').getTime();
    const hour = 60 * 60 * 1000;
    const day = 24 * hour;
    const judgingStart = new Date(baseTime + 5 * day);

    const compPublished = await prisma.competition.create({
      data: {
        id: 'comp_lock_pub',
        slug: 'lock-pub-comp',
        title: 'Lock Pub Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.BOTH,
        minTeamSize: 1,
        maxTeamSize: 4,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'admin_owner',
        registrationStart: new Date(baseTime),
        registrationEnd: new Date(baseTime + 2 * day),
        competitionStart: new Date(baseTime + 1 * day),
        submissionEnd: new Date(baseTime + 4 * day),
        judgingStart,
        judgingEnd: new Date(baseTime + 7 * day),
        competitionEnd: new Date(baseTime + 8 * day),
      },
    });

    const compDraft = await prisma.competition.create({
      data: {
        id: 'comp_lock_draft',
        slug: 'lock-draft-comp',
        title: 'Lock Draft Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.DRAFT,
        createdById: 'admin_owner',
        registrationStart: new Date(baseTime),
        registrationEnd: new Date(baseTime + 2 * day),
        competitionStart: new Date(baseTime + 1 * day),
        submissionEnd: new Date(baseTime + 4 * day),
        judgingStart,
        judgingEnd: new Date(baseTime + 7 * day),
        competitionEnd: new Date(baseTime + 8 * day),
      },
    });

    const compManageAll = await prisma.competition.create({
      data: {
        id: 'comp_lock_global',
        slug: 'lock-global-comp',
        title: 'Lock Global Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'admin_owner',
        registrationStart: new Date(baseTime),
        registrationEnd: new Date(baseTime + 2 * day),
        competitionStart: new Date(baseTime + 1 * day),
        submissionEnd: new Date(baseTime + 4 * day),
        judgingStart,
        judgingEnd: new Date(baseTime + 7 * day),
        competitionEnd: new Date(baseTime + 8 * day),
      },
    });

    // Teams for compPublished
    const teamOk = await prisma.competitionTeam.create({
      data: {
        id: 'team_lock_ok',
        competitionId: compPublished.id,
        name: 'Team Lock OK',
        normalizedName: 'team lock ok',
        leaderId: 'team_leader_ok',
        status: CompetitionTeamStatus.REGISTERED,
        registeredAt: new Date(baseTime + hour),
      },
    });
    await prisma.competitionTeamMember.create({
      data: {
        id: 'tm_lock_ok',
        teamId: teamOk.id,
        competitionId: compPublished.id,
        userId: 'team_leader_ok',
        role: CompetitionTeamMemberRole.LEADER,
        status: CompetitionTeamMemberStatus.ACCEPTED,
      },
    });

    const teamWithdrawn = await prisma.competitionTeam.create({
      data: {
        id: 'team_lock_bad',
        competitionId: compPublished.id,
        name: 'Team Lock Bad',
        normalizedName: 'team lock bad',
        leaderId: 'team_leader_bad',
        status: CompetitionTeamStatus.WITHDRAWN,
        registeredAt: new Date(baseTime + hour),
        withdrawnAt: new Date(baseTime + 2 * hour),
      },
    });
    await prisma.competitionTeamMember.create({
      data: {
        id: 'tm_lock_bad',
        teamId: teamWithdrawn.id,
        competitionId: compPublished.id,
        userId: 'team_leader_bad',
        role: CompetitionTeamMemberRole.LEADER,
        status: CompetitionTeamMemberStatus.ACCEPTED,
      },
    });

    // Registrations
    await prisma.competitionRegistration.createMany({
      data: [
        {
          id: 'reg_solo_ok',
          competitionId: compPublished.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: 'talent_solo',
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        {
          id: 'reg_team_ok',
          competitionId: compPublished.id,
          registrationType: CompetitionRegistrationType.TEAM,
          teamId: teamOk.id,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        {
          id: 'reg_draft',
          competitionId: compPublished.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: 'talent_draft',
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        {
          id: 'reg_sub_disq',
          competitionId: compPublished.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: 'talent_disq',
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        {
          id: 'reg_withdrawn',
          competitionId: compPublished.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: 'talent_withdrawn',
          status: CompetitionRegistrationStatus.WITHDRAWN,
          withdrawnAt: new Date(baseTime + 2 * hour),
        },
        {
          id: 'reg_cancelled',
          competitionId: compPublished.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: 'talent_cancelled',
          status: CompetitionRegistrationStatus.CANCELLED,
        },
        {
          id: 'reg_disq',
          competitionId: compPublished.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: 'talent_reg_disq',
          status: CompetitionRegistrationStatus.DISQUALIFIED,
        },
        {
          id: 'reg_team_bad',
          competitionId: compPublished.id,
          registrationType: CompetitionRegistrationType.TEAM,
          teamId: teamWithdrawn.id,
          // Deliberately REGISTERED on registration while team is WITHDRAWN to verify team status check
          status: CompetitionRegistrationStatus.REGISTERED,
        },
      ],
    });

    const submittedAt = new Date(baseTime + 3 * day);
    const reopenUntilFuture = new Date(judgingStart.getTime() - hour);

    // Submissions
    await prisma.competitionSubmission.createMany({
      data: [
        {
          id: 'sub_solo_ok',
          competitionId: compPublished.id,
          registrationId: 'reg_solo_ok',
          createdById: 'talent_solo',
          submittedById: 'talent_solo',
          submittedAt,
          reopenUntil: reopenUntilFuture,
          status: CompetitionSubmissionStatus.SUBMITTED,
          title: 'Solo Entry',
          summary: 'Solo Summary',
          currentVersion: 2,
        },
        {
          id: 'sub_team_ok',
          competitionId: compPublished.id,
          registrationId: 'reg_team_ok',
          createdById: 'team_leader_ok',
          submittedById: 'team_leader_ok',
          submittedAt,
          status: CompetitionSubmissionStatus.SUBMITTED,
          title: 'Team Entry',
          summary: 'Team Summary',
          currentVersion: 1,
        },
        {
          id: 'sub_draft',
          competitionId: compPublished.id,
          registrationId: 'reg_draft',
          createdById: 'talent_draft',
          reopenUntil: reopenUntilFuture,
          status: CompetitionSubmissionStatus.DRAFT,
          title: 'Draft Entry',
          summary: 'Draft Summary',
          currentVersion: 1,
        },
        {
          id: 'sub_disq',
          competitionId: compPublished.id,
          registrationId: 'reg_sub_disq',
          createdById: 'talent_disq',
          submittedById: 'talent_disq',
          submittedAt,
          disqualifiedAt: new Date(baseTime + 3.5 * day),
          disqualifiedById: 'admin_owner',
          disqualificationReason: 'Rule violation',
          status: CompetitionSubmissionStatus.DISQUALIFIED,
          title: 'Disq Entry',
          summary: 'Disq Summary',
          currentVersion: 1,
        },
        {
          id: 'sub_withdrawn',
          competitionId: compPublished.id,
          registrationId: 'reg_withdrawn',
          createdById: 'talent_withdrawn',
          submittedById: 'talent_withdrawn',
          submittedAt,
          status: CompetitionSubmissionStatus.SUBMITTED,
          title: 'Withdrawn Entry',
          summary: 'Withdrawn Summary',
          currentVersion: 1,
        },
        {
          id: 'sub_cancelled',
          competitionId: compPublished.id,
          registrationId: 'reg_cancelled',
          createdById: 'talent_cancelled',
          submittedById: 'talent_cancelled',
          submittedAt,
          status: CompetitionSubmissionStatus.SUBMITTED,
          title: 'Cancelled Entry',
          summary: 'Cancelled Summary',
          currentVersion: 1,
        },
        {
          id: 'sub_reg_disq',
          competitionId: compPublished.id,
          registrationId: 'reg_disq',
          createdById: 'talent_reg_disq',
          submittedById: 'talent_reg_disq',
          submittedAt,
          status: CompetitionSubmissionStatus.SUBMITTED,
          title: 'Reg Disq Entry',
          summary: 'Reg Disq Summary',
          currentVersion: 1,
        },
        {
          id: 'sub_team_bad',
          competitionId: compPublished.id,
          registrationId: 'reg_team_bad',
          createdById: 'team_leader_bad',
          submittedById: 'team_leader_bad',
          submittedAt,
          status: CompetitionSubmissionStatus.SUBMITTED,
          title: 'Team Bad Entry',
          summary: 'Team Bad Summary',
          currentVersion: 1,
        },
      ],
    });

    await prisma.competitionSubmissionVersion.createMany({
      data: [
        {
          id: 'ver_solo_1',
          submissionId: 'sub_solo_ok',
          versionNumber: 1,
          title: 'Solo Entry v1',
          summary: 'Solo Summary v1',
          externalLinksJson: [],
          mediaSnapshotJson: [],
          submittedByUserId: 'talent_solo',
          submittedAt: new Date(baseTime + 2.5 * day),
        },
        {
          id: 'ver_solo_2',
          submissionId: 'sub_solo_ok',
          versionNumber: 2,
          title: 'Solo Entry',
          summary: 'Solo Summary',
          externalLinksJson: [],
          mediaSnapshotJson: [],
          submittedByUserId: 'talent_solo',
          submittedAt,
        },
        {
          id: 'ver_team_1',
          submissionId: 'sub_team_ok',
          versionNumber: 1,
          title: 'Team Entry',
          summary: 'Team Summary',
          externalLinksJson: [],
          mediaSnapshotJson: [],
          submittedByUserId: 'team_leader_ok',
          submittedAt,
        },
      ],
    });

    // Invalid ID & non-existent competition
    await assert.rejects(
      () => service.lockCompetitionSubmissionsByAdmin(ownerAuth, 'bad!', judgingStart),
      BadRequestException,
    );
    await assert.rejects(
      () => service.lockCompetitionSubmissionsByAdmin(ownerAuth, 'comp_missing_999', judgingStart),
      NotFoundException,
    );

    // 1. Before judgingStart returns 409 and changes nothing
    await assert.rejects(
      () =>
        service.lockCompetitionSubmissionsByAdmin(
          ownerAuth,
          compPublished.id,
          new Date(judgingStart.getTime() - 1),
        ),
      ConflictException,
    );
    const beforeBoundarySolo = await prisma.competitionSubmission.findUniqueOrThrow({
      where: { id: 'sub_solo_ok' },
    });
    assert.equal(beforeBoundarySolo.status, CompetitionSubmissionStatus.SUBMITTED);

    // 4. Non-PUBLISHED competition rejected
    await assert.rejects(
      () => service.lockCompetitionSubmissionsByAdmin(ownerAuth, compDraft.id, judgingStart),
      ConflictException,
    );

    // 6 & 7. Non-creator ADMIN and SUPER_ADMIN without competition:manage_all rejected
    await assert.rejects(
      () =>
        service.lockCompetitionSubmissionsByAdmin(otherAdminAuth, compPublished.id, judgingStart),
      ForbiddenException,
    );
    await assert.rejects(
      () =>
        service.lockCompetitionSubmissionsByAdmin(
          superNoManageAllAuth,
          compPublished.id,
          judgingStart,
        ),
      ForbiddenException,
    );

    // 8. SUPER_ADMIN with effective competition:manage_all permits global management
    const globalSummary = await service.lockCompetitionSubmissionsByAdmin(
      superGlobalAuth,
      compManageAll.id,
      judgingStart,
    );
    assert.equal(globalSummary.competitionId, compManageAll.id);
    assert.equal(globalSummary.lockedCount, 0);

    // 12. Missing matching immutable version fails closed and rolls back all changes
    await prisma.competitionSubmission.update({
      where: { id: 'sub_team_ok' },
      data: { currentVersion: 99 },
    });
    await assert.rejects(
      () => service.lockCompetitionSubmissionsByAdmin(ownerAuth, compPublished.id, judgingStart),
      InternalServerErrorException,
    );
    const soloAfterMissingVer = await prisma.competitionSubmission.findUniqueOrThrow({
      where: { id: 'sub_solo_ok' },
    });
    assert.equal(soloAfterMissingVer.status, CompetitionSubmissionStatus.SUBMITTED);
    assert.equal(
      await prisma.competitionSubmissionAuditLog.count({
        where: { action: CompetitionSubmissionAuditAction.LOCKED },
      }),
      0,
    );
    await prisma.competitionSubmission.update({
      where: { id: 'sub_team_ok' },
      data: { currentVersion: 1 },
    });

    // 21. Audit failure rolls back all submission locks
    const rollbackPrisma = {
      $transaction: async (fn) =>
        prisma.$transaction(async (tx) => {
          const proxyTx = new Proxy(tx, {
            get(target, prop) {
              if (prop === 'competitionSubmissionAuditLog') {
                return {
                  create: async () => {
                    throw new Error('Simulated audit log failure');
                  },
                };
              }
              return Reflect.get(target, prop);
            },
          });
          return fn(proxyTx);
        }),
    };
    const rollbackService = new CompetitionsSubmissionsService(
      rollbackPrisma,
      eligibilityService,
      mediaService,
    );
    await assert.rejects(
      () =>
        rollbackService.lockCompetitionSubmissionsByAdmin(
          ownerAuth,
          compPublished.id,
          judgingStart,
        ),
      /Simulated audit log failure/,
    );
    const soloAfterAuditFail = await prisma.competitionSubmission.findUniqueOrThrow({
      where: { id: 'sub_solo_ok' },
    });
    assert.equal(soloAfterAuditFail.status, CompetitionSubmissionStatus.SUBMITTED);
    assert.equal(soloAfterAuditFail.lockedVersionId, null);

    // 2, 5, 9, 10, 11, 13, 14, 15, 16, 17, 18. Exact judgingStart succeeds
    const lockSummary = await service.lockCompetitionSubmissionsByAdmin(
      ownerAuth,
      compPublished.id,
      judgingStart,
    );
    assert.deepEqual(lockSummary, {
      competitionId: compPublished.id,
      lockedCount: 2,
      skippedAlreadyLockedCount: 0,
      unsubmittedDraftCount: 1,
      excludedCount: 5,
      lockedAt: judgingStart.toISOString(),
    });

    const lockedSolo = await prisma.competitionSubmission.findUniqueOrThrow({
      where: { id: 'sub_solo_ok' },
    });
    assert.equal(lockedSolo.status, CompetitionSubmissionStatus.LOCKED);
    assert.equal(lockedSolo.lockedVersionId, 'ver_solo_2');
    assert.equal(lockedSolo.lockedById, 'admin_owner');
    assert.equal(lockedSolo.reopenUntil, null);
    assert.equal(lockedSolo.lockedAt?.toISOString(), judgingStart.toISOString());

    const lockedTeam = await prisma.competitionSubmission.findUniqueOrThrow({
      where: { id: 'sub_team_ok' },
    });
    assert.equal(lockedTeam.status, CompetitionSubmissionStatus.LOCKED);
    assert.equal(lockedTeam.lockedVersionId, 'ver_team_1');
    assert.equal(lockedTeam.lockedById, 'admin_owner');
    assert.equal(lockedTeam.reopenUntil, null);

    const draftAfter = await prisma.competitionSubmission.findUniqueOrThrow({
      where: { id: 'sub_draft' },
    });
    assert.equal(draftAfter.status, CompetitionSubmissionStatus.DRAFT);
    assert.equal(draftAfter.lockedVersionId, null);

    const disqAfter = await prisma.competitionSubmission.findUniqueOrThrow({
      where: { id: 'sub_disq' },
    });
    assert.equal(disqAfter.status, CompetitionSubmissionStatus.DISQUALIFIED);

    for (const excludedId of ['sub_withdrawn', 'sub_cancelled', 'sub_reg_disq', 'sub_team_bad']) {
      const row = await prisma.competitionSubmission.findUniqueOrThrow({
        where: { id: excludedId },
      });
      assert.equal(row.status, CompetitionSubmissionStatus.SUBMITTED);
      assert.equal(row.lockedVersionId, null);
    }

    const soloAuditLogs = await prisma.competitionSubmissionAuditLog.findMany({
      where: { submissionId: 'sub_solo_ok', action: CompetitionSubmissionAuditAction.LOCKED },
    });
    assert.equal(soloAuditLogs.length, 1);
    assert.equal(soloAuditLogs[0].actorUserId, 'admin_owner');
    assert.equal(soloAuditLogs[0].previousStatus, CompetitionSubmissionStatus.SUBMITTED);
    assert.equal(soloAuditLogs[0].newStatus, CompetitionSubmissionStatus.LOCKED);

    // 3 & 19. After judgingStart, repeated finalization is idempotent
    const afterJudgingStart = new Date(judgingStart.getTime() + hour);
    const repeatSummary = await service.lockCompetitionSubmissionsByAdmin(
      ownerAuth,
      compPublished.id,
      afterJudgingStart,
    );
    assert.deepEqual(repeatSummary, {
      competitionId: compPublished.id,
      lockedCount: 0,
      skippedAlreadyLockedCount: 2,
      unsubmittedDraftCount: 1,
      excludedCount: 5,
      lockedAt: afterJudgingStart.toISOString(),
    });
    assert.equal(
      await prisma.competitionSubmissionAuditLog.count({
        where: { action: CompetitionSubmissionAuditAction.LOCKED },
      }),
      2,
    );

    // 20. Concurrent finalization requests do not duplicate audit records or transitions
    const compConc = await prisma.competition.create({
      data: {
        id: 'comp_lock_conc',
        slug: 'lock-conc-comp',
        title: 'Lock Conc Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'admin_owner',
        registrationStart: new Date(baseTime),
        registrationEnd: new Date(baseTime + 2 * day),
        competitionStart: new Date(baseTime + 1 * day),
        submissionEnd: new Date(baseTime + 4 * day),
        judgingStart,
        judgingEnd: new Date(baseTime + 7 * day),
        competitionEnd: new Date(baseTime + 8 * day),
      },
    });
    await prisma.competitionRegistration.create({
      data: {
        id: 'reg_conc_1',
        competitionId: compConc.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: 'talent_solo',
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    await prisma.competitionSubmission.create({
      data: {
        id: 'sub_conc_1',
        competitionId: compConc.id,
        registrationId: 'reg_conc_1',
        createdById: 'talent_solo',
        submittedById: 'talent_solo',
        submittedAt,
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Conc Entry',
        summary: 'Conc Summary',
        currentVersion: 1,
      },
    });
    await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_conc_1',
        submissionId: 'sub_conc_1',
        versionNumber: 1,
        title: 'Conc Entry',
        summary: 'Conc Summary',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'talent_solo',
        submittedAt,
      },
    });

    const [c1, c2] = await Promise.allSettled([
      service.lockCompetitionSubmissionsByAdmin(ownerAuth, compConc.id, afterJudgingStart),
      service.lockCompetitionSubmissionsByAdmin(superGlobalAuth, compConc.id, afterJudgingStart),
    ]);
    assert.equal(c1.status, 'fulfilled');
    assert.equal(c2.status, 'fulfilled');
    assert.equal(c1.value.lockedCount + c2.value.lockedCount, 1);
    assert.equal(c1.value.skippedAlreadyLockedCount + c2.value.skippedAlreadyLockedCount, 1);
    assert.equal(
      await prisma.competitionSubmissionAuditLog.count({
        where: { submissionId: 'sub_conc_1', action: CompetitionSubmissionAuditAction.LOCKED },
      }),
      1,
    );

    // 22. Existing immutability triggers and locking CHECK constraint remain enforced
    await assert.rejects(
      () =>
        prisma.$executeRaw`
          UPDATE "competition_submission_versions"
          SET "title" = 'Tampered'
          WHERE "id" = 'ver_solo_2'
        `,
      /immutable/i,
    );

    // 23. Default timestamp is evaluated after acquiring Competition FOR UPDATE lock
    const postNow = Date.now();
    const compPostLock = await prisma.competition.create({
      data: {
        id: 'comp_lock_post_time',
        slug: 'lock-post-time-comp',
        title: 'Lock Post Time Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'admin_owner',
        registrationStart: new Date(postNow - 5 * day),
        registrationEnd: new Date(postNow - 3 * day),
        competitionStart: new Date(postNow - 4 * day),
        submissionEnd: new Date(postNow - 1 * day),
        judgingStart: new Date(postNow - 1000),
        judgingEnd: new Date(postNow + 2 * day),
        competitionEnd: new Date(postNow + 3 * day),
      },
    });
    await prisma.competitionRegistration.create({
      data: {
        id: 'reg_post_time_1',
        competitionId: compPostLock.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: 'talent_solo',
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    await prisma.competitionSubmission.create({
      data: {
        id: 'sub_post_time_1',
        competitionId: compPostLock.id,
        registrationId: 'reg_post_time_1',
        createdById: 'talent_solo',
        submittedById: 'talent_solo',
        submittedAt,
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Post Lock Time Entry',
        summary: 'Post Lock Time Summary',
        currentVersion: 1,
      },
    });
    await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_post_time_1',
        submissionId: 'sub_post_time_1',
        versionNumber: 1,
        title: 'Post Lock Time Entry',
        summary: 'Post Lock Time Summary',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'talent_solo',
        submittedAt,
      },
    });

    let lockAcquiredInTx;
    const lockAcquiredPromise = new Promise((resolve) => {
      lockAcquiredInTx = resolve;
    });
    let lockReleasedAtMs = 0;

    const blockerPromise = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM competitions WHERE id = ${compPostLock.id} FOR UPDATE`;
      lockAcquiredInTx();
      await new Promise((r) => setTimeout(r, 80));
      lockReleasedAtMs = Date.now();
    });

    await lockAcquiredPromise;
    const lockCallPromise = service.lockCompetitionSubmissionsByAdmin(ownerAuth, compPostLock.id);
    await blockerPromise;
    const postLockSummary = await lockCallPromise;
    assert.equal(postLockSummary.lockedCount, 1);
    assert.ok(new Date(postLockSummary.lockedAt).getTime() >= lockReleasedAtMs);
  } finally {
    await cleanup();
  }
});
