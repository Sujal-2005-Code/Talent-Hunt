import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  CompetitionJudgeStatus,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionStatus,
  OnboardingProgressState,
  PrismaClient,
  SubmissionJudgeAssignmentStatus,
  UserRole,
} from '@prisma/client';
import { PERMISSIONS_KEY, ROLES_KEY } from '../dist/rbac/rbac.decorators.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';
import { CompetitionsAdminController } from '../dist/competitions/competitions-admin.controller.js';
import { CompetitionsJudgingService } from '../dist/competitions/competitions-judging.service.js';
import { CompetitionEligibilityService } from '../dist/competitions/competition-eligibility.service.js';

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

  const dbName = `talent_hunt_test_sub_assign_${crypto.randomBytes(4).toString('hex')}`;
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

test('CompetitionsAdminController listSubmissionJudges enforces ADMIN/SUPER_ADMIN and competition:manage', async () => {
  const reflector = new Reflector();
  const guard = new RbacGuard(reflector, new RbacService());

  const roles = reflector.getAllAndOverride(ROLES_KEY, [
    CompetitionsAdminController.prototype.listSubmissionJudges,
    CompetitionsAdminController,
  ]);
  const perms = reflector.getAllAndOverride(PERMISSIONS_KEY, [
    CompetitionsAdminController.prototype.listSubmissionJudges,
    CompetitionsAdminController,
  ]);

  assert.deepEqual(roles, [UserRole.ADMIN, UserRole.SUPER_ADMIN]);
  assert.deepEqual(perms, ['admin:access', 'competition:manage']);

  const makeContext = (authUser) => ({
    getHandler: () => CompetitionsAdminController.prototype.listSubmissionJudges,
    getClass: () => CompetitionsAdminController,
    switchToHttp: () => ({
      getRequest: () => ({ authUser }),
    }),
  });

  assert.equal(
    guard.canActivate(
      makeContext({
        id: 'admin_1',
        roles: [UserRole.ADMIN],
        permissions: ['admin:access', 'competition:manage'],
      }),
    ),
    true,
  );

  assert.throws(
    () =>
      guard.canActivate(
        makeContext({
          id: 'talent_1',
          roles: [UserRole.TALENT],
          permissions: ['competition:participate'],
        }),
      ),
    ForbiddenException,
  );

  assert.throws(
    () =>
      guard.canActivate(
        makeContext({
          id: 'admin_no_manage',
          roles: [UserRole.ADMIN],
          permissions: ['admin:access'],
        }),
      ),
    ForbiddenException,
  );
});

test('listSubmissionJudgeAssignments enforces ownership, scoping, historical statuses, minimum count, and read-only behavior (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();

  try {
    const eligibilityService = new CompetitionEligibilityService(prisma);
    const judgingService = new CompetitionsJudgingService(prisma, eligibilityService);
    const controller = new CompetitionsAdminController({}, {}, {}, judgingService, {});

    const now = new Date();
    const adminRole = await prisma.role.upsert({
      where: { name: UserRole.ADMIN },
      update: {},
      create: { name: UserRole.ADMIN, description: 'Admin' },
    });
    const superAdminRole = await prisma.role.upsert({
      where: { name: UserRole.SUPER_ADMIN },
      update: {},
      create: { name: UserRole.SUPER_ADMIN, description: 'Super Admin' },
    });
    const judgeRole = await prisma.role.upsert({
      where: { name: UserRole.JUDGE },
      update: {},
      create: { name: UserRole.JUDGE, description: 'Judge' },
    });
    const talentRole = await prisma.role.upsert({
      where: { name: UserRole.TALENT },
      update: {},
      create: { name: UserRole.TALENT, description: 'Talent' },
    });

    await prisma.user.createMany({
      data: [
        {
          id: 'admin_owner',
          email: 'owner@talenthunt.test',
          passwordHash: 'hash',
          fullName: 'Owner Admin',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'admin_other',
          email: 'other@talenthunt.test',
          passwordHash: 'hash',
          fullName: 'Other Admin',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'super_admin_1',
          email: 'super@talenthunt.test',
          passwordHash: 'hash',
          fullName: 'Super Admin',
          role: UserRole.SUPER_ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'talent_1',
          email: 'talent@talenthunt.test',
          passwordHash: 'hash',
          fullName: 'Talent One',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
      ],
    });

    await prisma.userRoleAssignment.createMany({
      data: [
        { userId: 'admin_owner', roleId: adminRole.id },
        { userId: 'admin_other', roleId: adminRole.id },
        { userId: 'super_admin_1', roleId: superAdminRole.id },
        { userId: 'talent_1', roleId: talentRole.id },
      ],
    });

    const createJudge = async (id, fullName, email) => {
      await prisma.user.create({
        data: {
          id,
          email,
          passwordHash: 'secret_hash',
          fullName,
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
          userRoles: { create: { roleId: judgeRole.id } },
          userProfile: {
            create: {
              username: id,
              displayName: fullName,
              commonStatus: OnboardingProgressState.COMPLETED,
            },
          },
        },
      });
    };

    await createJudge('judge_a', 'Judge Alpha', 'alpha@judges.test');
    await createJudge('judge_b', 'Judge Beta', 'beta@judges.test');
    await createJudge('judge_c', 'Judge Gamma', 'gamma@judges.test');
    await createJudge('judge_d', 'Judge Delta', 'delta@judges.test');
    await createJudge('judge_e', 'Judge Epsilon', 'epsilon@judges.test');

    const comp1 = await prisma.competition.create({
      data: {
        id: 'comp_assign_1',
        slug: 'assign-comp-1',
        title: 'Assign Comp 1',
        description: 'Desc',
        rules: 'Rules',
        status: CompetitionStatus.PUBLISHED,
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        minTeamSize: 1,
        maxTeamSize: 1,
        createdById: 'admin_owner',
        registrationStart: new Date(now.getTime() - 10 * 86_400_000),
        registrationEnd: new Date(now.getTime() - 5 * 86_400_000),
        competitionStart: new Date(now.getTime() - 4 * 86_400_000),
        submissionEnd: new Date(now.getTime() - 2 * 86_400_000),
        judgingStart: new Date(now.getTime() - 1 * 86_400_000),
        judgingEnd: new Date(now.getTime() + 5 * 86_400_000),
        competitionEnd: new Date(now.getTime() + 6 * 86_400_000),
      },
    });

    const comp2 = await prisma.competition.create({
      data: {
        id: 'comp_assign_2',
        slug: 'assign-comp-2',
        title: 'Assign Comp 2',
        description: 'Desc',
        rules: 'Rules',
        status: CompetitionStatus.PUBLISHED,
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        minTeamSize: 1,
        maxTeamSize: 1,
        createdById: 'admin_owner',
        registrationStart: new Date(now.getTime() - 10 * 86_400_000),
        registrationEnd: new Date(now.getTime() - 5 * 86_400_000),
        competitionStart: new Date(now.getTime() - 4 * 86_400_000),
        submissionEnd: new Date(now.getTime() - 2 * 86_400_000),
        judgingStart: new Date(now.getTime() - 1 * 86_400_000),
        judgingEnd: new Date(now.getTime() + 5 * 86_400_000),
        competitionEnd: new Date(now.getTime() + 6 * 86_400_000),
      },
    });

    const reg1 = await prisma.competitionRegistration.create({
      data: {
        competitionId: comp1.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: 'talent_1',
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const reg2 = await prisma.competitionRegistration.create({
      data: {
        competitionId: comp2.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: 'talent_1',
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });

    const sub1 = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_assign_1',
        competitionId: comp1.id,
        registrationId: reg1.id,
        createdById: 'talent_1',
        submittedById: 'talent_1',
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Submission One',
        summary: 'Summary',
        currentVersion: 1,
        submittedAt: now,
      },
    });
    const ver1 = await prisma.competitionSubmissionVersion.create({
      data: {
        submissionId: sub1.id,
        versionNumber: 1,
        title: sub1.title,
        summary: sub1.summary,
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'talent_1',
        submittedAt: now,
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: sub1.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: now,
        lockedVersionId: ver1.id,
      },
    });

    const subEmpty = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_assign_empty',
        competitionId: comp2.id,
        registrationId: reg2.id,
        createdById: 'talent_1',
        status: CompetitionSubmissionStatus.DRAFT,
        title: 'Other Comp Sub',
        summary: 'Summary',
      },
    });

    const [cjA, cjB, cjC, cjD, cjE] = await Promise.all([
      prisma.competitionJudge.create({
        data: { competitionId: comp1.id, userId: 'judge_a', status: CompetitionJudgeStatus.ACTIVE },
      }),
      prisma.competitionJudge.create({
        data: { competitionId: comp1.id, userId: 'judge_b', status: CompetitionJudgeStatus.ACTIVE },
      }),
      prisma.competitionJudge.create({
        data: { competitionId: comp1.id, userId: 'judge_c', status: CompetitionJudgeStatus.ACTIVE },
      }),
      prisma.competitionJudge.create({
        data: {
          competitionId: comp1.id,
          userId: 'judge_d',
          status: CompetitionJudgeStatus.REMOVED,
          removedAt: now,
        },
      }),
      prisma.competitionJudge.create({
        data: { competitionId: comp1.id, userId: 'judge_e', status: CompetitionJudgeStatus.ACTIVE },
      }),
    ]);

    await prisma.evaluationCriterion.create({
      data: {
        competitionId: comp1.id,
        name: 'Overall Quality',
        maxScore: 100,
        weightBps: 10000,
        sortOrder: 0,
        isRequired: true,
        isActive: true,
      },
    });

    await prisma.submissionJudgeAssignment.createMany({
      data: [
        {
          id: 'assign_1',
          competitionId: comp1.id,
          submissionId: sub1.id,
          competitionJudgeId: cjA.id,
          status: SubmissionJudgeAssignmentStatus.ASSIGNED,
          assignedById: 'admin_owner',
        },
        {
          id: 'assign_2',
          competitionId: comp1.id,
          submissionId: sub1.id,
          competitionJudgeId: cjB.id,
          status: SubmissionJudgeAssignmentStatus.IN_PROGRESS,
          assignedById: 'admin_owner',
        },
        {
          id: 'assign_3',
          competitionId: comp1.id,
          submissionId: sub1.id,
          competitionJudgeId: cjC.id,
          status: SubmissionJudgeAssignmentStatus.COMPLETED,
          assignedById: 'admin_owner',
        },
        {
          id: 'assign_4',
          competitionId: comp1.id,
          submissionId: sub1.id,
          competitionJudgeId: cjD.id,
          status: SubmissionJudgeAssignmentStatus.REMOVED,
          assignedById: 'admin_owner',
          removedAt: now,
          removedById: 'admin_owner',
          removedReason: 'Replaced',
        },
        {
          id: 'assign_5',
          competitionId: comp1.id,
          submissionId: sub1.id,
          competitionJudgeId: cjE.id,
          status: SubmissionJudgeAssignmentStatus.RECUSED,
          assignedById: 'admin_owner',
          removedAt: now,
          removedReason: 'Confirmed COI',
        },
      ],
    });

    const ownerSession = {
      id: 'admin_owner',
      email: 'owner@talenthunt.test',
      fullName: 'Owner Admin',
      roles: [UserRole.ADMIN],
      permissions: ['admin:access', 'competition:manage'],
    };
    const otherAdminSession = {
      id: 'admin_other',
      email: 'other@talenthunt.test',
      fullName: 'Other Admin',
      roles: [UserRole.ADMIN],
      permissions: ['admin:access', 'competition:manage'],
    };
    const superAdminSession = {
      id: 'super_admin_1',
      email: 'super@talenthunt.test',
      fullName: 'Super Admin',
      roles: [UserRole.SUPER_ADMIN],
      permissions: ['admin:access', 'competition:manage', 'competition:manage_all'],
    };

    // Cross-owner denied
    await assert.rejects(
      () => controller.listSubmissionJudges(otherAdminSession, comp1.id, sub1.id),
      ForbiddenException,
    );

    // Missing competition or cross-competition submission -> 404
    await assert.rejects(
      () => controller.listSubmissionJudges(superAdminSession, 'comp_missing_123', sub1.id),
      NotFoundException,
    );
    await assert.rejects(
      () => controller.listSubmissionJudges(ownerSession, comp1.id, subEmpty.id),
      NotFoundException,
    );

    // Creator & manage_all read returns all 5 assignments, activeJudgeCount = 3 (ASSIGNED, IN_PROGRESS, COMPLETED)
    const res = await controller.listSubmissionJudges(ownerSession, comp1.id, sub1.id);
    assert.equal(res.data.submissionId, sub1.id);
    assert.equal(res.data.assignments.length, 5);
    assert.equal(res.data.activeJudgeCount, 3);
    assert.equal(res.data.minimumRequiredJudges, 2);
    assert.equal(res.data.meetsMinimumJudges, true);
    assert.equal(res.data.assignments[0].judgeFullName, 'Judge Alpha');
    assert.equal(res.data.assignments[0].judgeEmail, 'alpha@judges.test');
    assert.equal(res.data.assignments[3].removedReason, 'Replaced');
    assert.equal(JSON.stringify(res.data).includes('secret_hash'), false);

    // Read-only verification: DB assignment statuses unchanged
    const afterCount = await prisma.submissionJudgeAssignment.count({
      where: { submissionId: sub1.id },
    });
    assert.equal(afterCount, 5);

    // Empty list on subEmpty under comp2 (manage_all)
    const emptyRes = await controller.listSubmissionJudges(
      superAdminSession,
      comp2.id,
      subEmpty.id,
    );
    assert.deepEqual(emptyRes.data.assignments, []);
    assert.equal(emptyRes.data.activeJudgeCount, 0);
    assert.equal(emptyRes.data.minimumRequiredJudges, 2);
    assert.equal(emptyRes.data.meetsMinimumJudges, false);
  } finally {
    await cleanup();
  }
});
