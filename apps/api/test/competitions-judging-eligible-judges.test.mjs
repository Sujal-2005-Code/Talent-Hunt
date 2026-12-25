import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  CompetitionJudgeStatus,
  CompetitionParticipationMode,
  CompetitionStatus,
  OnboardingProgressState,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PERMISSIONS_KEY, ROLES_KEY } from '../dist/rbac/rbac.decorators.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';
import { CompetitionsAdminController } from '../dist/competitions/competitions-admin.controller.js';
import { CompetitionsJudgingService } from '../dist/competitions/competitions-judging.service.js';
import { CompetitionEligibilityService } from '../dist/competitions/competition-eligibility.service.js';
import { ListEligibleJudgesQueryDto } from '../dist/competitions/dto/list-eligible-judges-query.dto.js';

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

  const dbName = `talent_hunt_test_elig_judges_${crypto.randomBytes(4).toString('hex')}`;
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

test('ListEligibleJudgesQueryDto validates search, page, and limit bounds', async () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  const valid = await pipe.transform(
    { search: '  ada  ', page: '2', limit: '15' },
    { type: 'query', metatype: ListEligibleJudgesQueryDto },
  );
  assert.equal(valid.search, 'ada');
  assert.equal(valid.page, 2);
  assert.equal(valid.limit, 15);

  const blankSearch = await pipe.transform(
    { search: '   ' },
    { type: 'query', metatype: ListEligibleJudgesQueryDto },
  );
  assert.equal(blankSearch.search, undefined);

  for (const invalidPayload of [
    { page: '0' },
    { page: '1.5' },
    { limit: '0' },
    { limit: '51' },
    { search: 'x'.repeat(121) },
    { extra: 'bad' },
  ]) {
    const dto = plainToInstance(ListEligibleJudgesQueryDto, invalidPayload);
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    assert.ok(
      errors.length > 0,
      `Expected validation errors for ${JSON.stringify(invalidPayload)}`,
    );
  }
});

test('CompetitionsAdminController listEligibleJudges enforces ADMIN/SUPER_ADMIN and competition:manage', async () => {
  const reflector = new Reflector();
  const guard = new RbacGuard(reflector, new RbacService());

  const roles = reflector.getAllAndOverride(ROLES_KEY, [
    CompetitionsAdminController.prototype.listEligibleJudges,
    CompetitionsAdminController,
  ]);
  const perms = reflector.getAllAndOverride(PERMISSIONS_KEY, [
    CompetitionsAdminController.prototype.listEligibleJudges,
    CompetitionsAdminController,
  ]);

  assert.deepEqual(roles, [UserRole.ADMIN, UserRole.SUPER_ADMIN]);
  assert.deepEqual(perms, ['admin:access', 'competition:manage']);

  const makeContext = (authUser) => ({
    getHandler: () => CompetitionsAdminController.prototype.listEligibleJudges,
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

test('listEligibleJudges enforces eligibility, pool exclusions, search, pagination, ownership, and lifecycle (isolated PostgreSQL)', async () => {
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
      ],
    });
    await prisma.userRoleAssignment.createMany({
      data: [
        { userId: 'admin_owner', roleId: adminRole.id },
        { userId: 'admin_other', roleId: adminRole.id },
        { userId: 'super_admin_1', roleId: superAdminRole.id },
      ],
    });

    const createJudgeCandidate = async ({
      id,
      fullName,
      email,
      username,
      primaryRole = UserRole.JUDGE,
      assignJudgeRole = true,
      status = AccountStatus.ACTIVE,
      emailVerified = true,
    }) => {
      await prisma.user.create({
        data: {
          id,
          email,
          passwordHash: 'secret_hash',
          fullName,
          role: primaryRole,
          status,
          emailVerified,
          ...(assignJudgeRole
            ? { userRoles: { create: { roleId: judgeRole.id } } }
            : { userRoles: { create: { roleId: talentRole.id } } }),
          ...(username
            ? {
                userProfile: {
                  create: {
                    username,
                    displayName: fullName,
                    commonStatus: OnboardingProgressState.COMPLETED,
                  },
                },
              }
            : {}),
        },
      });
    };

    await createJudgeCandidate({
      id: 'judge_ada',
      fullName: 'Ada Lovelace',
      email: 'ada@judges.test',
      username: 'adalovelace',
    });
    await createJudgeCandidate({
      id: 'judge_grace',
      fullName: 'Grace Hopper',
      email: 'grace@judges.test',
      username: 'ghopper',
      primaryRole: UserRole.TALENT,
      assignJudgeRole: true,
    });
    await createJudgeCandidate({
      id: 'judge_alan',
      fullName: 'Alan Turing',
      email: 'alan@judges.test',
      username: 'alanturing',
    });
    await createJudgeCandidate({
      id: 'judge_active_pool',
      fullName: 'Active Pool Judge',
      email: 'active@judges.test',
      username: 'activepool',
    });
    await createJudgeCandidate({
      id: 'judge_removed_pool',
      fullName: 'Removed Pool Judge',
      email: 'removed@judges.test',
      username: 'removedpool',
    });
    await createJudgeCandidate({
      id: 'judge_unverified',
      fullName: 'Unverified Judge',
      email: 'unverified@judges.test',
      username: 'unverifiedj',
      emailVerified: false,
    });
    await createJudgeCandidate({
      id: 'judge_suspended',
      fullName: 'Suspended Judge',
      email: 'suspended@judges.test',
      username: 'suspendedj',
      status: AccountStatus.SUSPENDED,
    });
    await createJudgeCandidate({
      id: 'talent_only',
      fullName: 'Talent Only',
      email: 'talent@judges.test',
      username: 'talentonly',
      primaryRole: UserRole.TALENT,
      assignJudgeRole: false,
    });

    const compPublished = await prisma.competition.create({
      data: {
        id: 'comp_elig_pub',
        slug: 'elig-pub',
        title: 'Elig Pub',
        description: 'Desc',
        rules: 'Rules',
        status: CompetitionStatus.PUBLISHED,
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        minTeamSize: 1,
        maxTeamSize: 1,
        createdById: 'admin_owner',
        registrationStart: new Date(now.getTime() - 10 * 86_400_000),
        registrationEnd: new Date(now.getTime() + 5 * 86_400_000),
        competitionStart: new Date(now.getTime() - 5 * 86_400_000),
        submissionEnd: new Date(now.getTime() + 6 * 86_400_000),
        judgingStart: new Date(now.getTime() + 7 * 86_400_000),
        judgingEnd: new Date(now.getTime() + 9 * 86_400_000),
        competitionEnd: new Date(now.getTime() + 10 * 86_400_000),
      },
    });

    const compOther = await prisma.competition.create({
      data: {
        id: 'comp_elig_other',
        slug: 'elig-other',
        title: 'Elig Other',
        description: 'Desc',
        rules: 'Rules',
        status: CompetitionStatus.DRAFT,
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        minTeamSize: 1,
        maxTeamSize: 1,
        createdById: 'admin_owner',
        registrationStart: new Date(now.getTime() + 1 * 86_400_000),
        registrationEnd: new Date(now.getTime() + 5 * 86_400_000),
        competitionStart: new Date(now.getTime() + 2 * 86_400_000),
        submissionEnd: new Date(now.getTime() + 6 * 86_400_000),
        judgingStart: new Date(now.getTime() + 7 * 86_400_000),
        judgingEnd: new Date(now.getTime() + 9 * 86_400_000),
        competitionEnd: new Date(now.getTime() + 10 * 86_400_000),
      },
    });

    const compCompleted = await prisma.competition.create({
      data: {
        id: 'comp_elig_done',
        slug: 'elig-done',
        title: 'Elig Done',
        description: 'Desc',
        rules: 'Rules',
        status: CompetitionStatus.COMPLETED,
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        minTeamSize: 1,
        maxTeamSize: 1,
        createdById: 'admin_owner',
        registrationStart: new Date(now.getTime() - 10 * 86_400_000),
        registrationEnd: new Date(now.getTime() - 8 * 86_400_000),
        competitionStart: new Date(now.getTime() - 7 * 86_400_000),
        submissionEnd: new Date(now.getTime() - 5 * 86_400_000),
        judgingStart: new Date(now.getTime() - 4 * 86_400_000),
        judgingEnd: new Date(now.getTime() - 2 * 86_400_000),
        competitionEnd: new Date(now.getTime() - 1 * 86_400_000),
      },
    });

    await prisma.competitionJudge.createMany({
      data: [
        {
          competitionId: compPublished.id,
          userId: 'judge_active_pool',
          status: CompetitionJudgeStatus.ACTIVE,
          assignedById: 'admin_owner',
        },
        {
          competitionId: compPublished.id,
          userId: 'judge_removed_pool',
          status: CompetitionJudgeStatus.REMOVED,
          assignedById: 'admin_owner',
          removedAt: now,
          removedById: 'admin_owner',
        },
        // Ada is in compOther, so she must still be eligible for compPublished
        {
          competitionId: compOther.id,
          userId: 'judge_ada',
          status: CompetitionJudgeStatus.ACTIVE,
          assignedById: 'admin_owner',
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
      () => controller.listEligibleJudges(otherAdminSession, compPublished.id, {}),
      ForbiddenException,
    );

    // Missing competition -> 404
    await assert.rejects(
      () => controller.listEligibleJudges(superAdminSession, 'comp_missing_123', {}),
      NotFoundException,
    );

    // Disallowed competition status (COMPLETED) -> 409
    await assert.rejects(
      () => controller.listEligibleJudges(ownerSession, compCompleted.id, {}),
      ConflictException,
    );

    // Eligible judges for compPublished (Ada, Alan, Grace sorted by fullName asc)
    const allRes = await controller.listEligibleJudges(ownerSession, compPublished.id, {});
    assert.deepEqual(
      allRes.data.judges.map((j) => j.userId),
      ['judge_ada', 'judge_alan', 'judge_grace'],
    );
    assert.equal(allRes.data.pagination.total, 3);
    assert.equal(JSON.stringify(allRes.data).includes('secret_hash'), false);

    // Pagination (page=2, limit=2 -> Grace)
    const page2 = await controller.listEligibleJudges(superAdminSession, compPublished.id, {
      page: 2,
      limit: 2,
    });
    assert.deepEqual(
      page2.data.judges.map((j) => j.userId),
      ['judge_grace'],
    );
    assert.equal(page2.data.pagination.totalPages, 2);

    // Search by username, fullName, or email
    const byUsername = await controller.listEligibleJudges(ownerSession, compPublished.id, {
      search: 'ghopper',
    });
    assert.deepEqual(
      byUsername.data.judges.map((j) => j.userId),
      ['judge_grace'],
    );

    const byEmail = await controller.listEligibleJudges(ownerSession, compPublished.id, {
      search: 'alan@judges',
    });
    assert.deepEqual(
      byEmail.data.judges.map((j) => j.userId),
      ['judge_alan'],
    );

    // DRAFT competition allows search too (excludes Ada who is already in compOther)
    const draftRes = await controller.listEligibleJudges(ownerSession, compOther.id, {});
    assert.equal(
      draftRes.data.judges.some((j) => j.userId === 'judge_ada'),
      false,
    );
    assert.equal(
      draftRes.data.judges.some((j) => j.userId === 'judge_active_pool'),
      true,
    );
  } finally {
    await cleanup();
  }
});
