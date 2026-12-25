import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ForbiddenException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionStatus,
  CompetitionTeamMemberRole,
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
  OnboardingProgressState,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ROLES_KEY, PERMISSIONS_KEY } from '../dist/rbac/rbac.decorators.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';
import { CompetitionsAdminController } from '../dist/competitions/competitions-admin.controller.js';
import { CompetitionsSubmissionsService } from '../dist/competitions/competitions-submissions.service.js';
import { CompetitionEligibilityService } from '../dist/competitions/competition-eligibility.service.js';
import { ListAdminSubmissionsQueryDto } from '../dist/competitions/dto/list-admin-submissions-query.dto.js';
import { MediaService } from '../dist/media/media.service.js';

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

  const dbName = `talent_hunt_test_admin_sub_list_${crypto.randomBytes(4).toString('hex')}`;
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

test('ListAdminSubmissionsQueryDto validates status, page, and limit bounds', async () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  const valid = await pipe.transform(
    { status: 'SUBMITTED', page: '2', limit: '10' },
    { type: 'query', metatype: ListAdminSubmissionsQueryDto },
  );
  assert.equal(valid.status, CompetitionSubmissionStatus.SUBMITTED);
  assert.equal(valid.page, 2);
  assert.equal(valid.limit, 10);

  for (const invalidPayload of [
    { status: 'UNKNOWN' },
    { page: '0' },
    { page: '1.5' },
    { limit: '0' },
    { limit: '51' },
    { extra: 'bad' },
  ]) {
    const dto = plainToInstance(ListAdminSubmissionsQueryDto, invalidPayload);
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    assert.ok(
      errors.length > 0,
      `Expected validation errors for ${JSON.stringify(invalidPayload)}`,
    );
  }
});

test('CompetitionsAdminController listCompetitionSubmissions enforces ADMIN/SUPER_ADMIN roles and competition:manage permissions', async () => {
  const reflector = new Reflector();
  const guard = new RbacGuard(reflector, new RbacService());

  const roles = reflector.getAllAndOverride(ROLES_KEY, [
    CompetitionsAdminController.prototype.listCompetitionSubmissions,
    CompetitionsAdminController,
  ]);
  const perms = reflector.getAllAndOverride(PERMISSIONS_KEY, [
    CompetitionsAdminController.prototype.listCompetitionSubmissions,
    CompetitionsAdminController,
  ]);

  assert.deepEqual(roles, [UserRole.ADMIN, UserRole.SUPER_ADMIN]);
  assert.deepEqual(perms, ['admin:access', 'competition:manage']);

  const makeContext = (authUser) => ({
    getHandler: () => CompetitionsAdminController.prototype.listCompetitionSubmissions,
    getClass: () => CompetitionsAdminController,
    switchToHttp: () => ({
      getRequest: () => ({ authUser }),
    }),
  });

  assert.throws(() => guard.canActivate(makeContext(undefined)), /Authentication required/);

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

test('Admin submissions list enforces ownership, manage_all, filtering, pagination, empty results, and privacy (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();

  try {
    const eligibilityService = new CompetitionEligibilityService(prisma);
    const mediaService = new MediaService(
      prisma,
      { get: () => undefined },
      { deleteAsset: async () => undefined },
    );
    const submissionsService = new CompetitionsSubmissionsService(
      prisma,
      eligibilityService,
      mediaService,
    );
    const controller = new CompetitionsAdminController({}, submissionsService, {}, {}, {});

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

    const createTalent = async (id, username, displayName) => {
      await prisma.user.create({
        data: {
          id,
          email: `${username}@private-email.test`,
          passwordHash: 'secret_hash',
          fullName: `Secret FullName ${username}`,
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
          userRoles: { create: { roleId: talentRole.id } },
          userProfile: {
            create: {
              username,
              displayName,
              commonStatus: OnboardingProgressState.COMPLETED,
            },
          },
          talentProfile: { create: { onboardingStatus: OnboardingProgressState.COMPLETED } },
        },
      });
    };

    await createTalent('talent_ind_1', 'indone', 'Solo Artist One');
    await createTalent('talent_team_lead', 'teamlead', 'Team Lead');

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

    const comp1 = await prisma.competition.create({
      data: {
        id: 'comp_admin_list_1',
        slug: 'admin-list-comp-1',
        title: 'Admin List Comp 1',
        description: 'Desc',
        rules: 'Rules',
        status: CompetitionStatus.PUBLISHED,
        participationMode: CompetitionParticipationMode.BOTH,
        minTeamSize: 2,
        maxTeamSize: 4,
        createdById: 'admin_owner',
        registrationStart: new Date(now.getTime() - 10 * 86_400_000),
        registrationEnd: new Date(now.getTime() - 5 * 86_400_000),
        competitionStart: new Date(now.getTime() - 4 * 86_400_000),
        submissionEnd: new Date(now.getTime() - 1 * 86_400_000),
        judgingStart: new Date(now.getTime() + 1 * 86_400_000),
        judgingEnd: new Date(now.getTime() + 3 * 86_400_000),
        competitionEnd: new Date(now.getTime() + 4 * 86_400_000),
        publishedAt: new Date(now.getTime() - 10 * 86_400_000),
      },
    });

    const emptyComp = await prisma.competition.create({
      data: {
        id: 'comp_admin_list_empty',
        slug: 'admin-list-empty',
        title: 'Admin List Empty',
        description: 'Desc',
        rules: 'Rules',
        status: CompetitionStatus.PUBLISHED,
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        minTeamSize: 1,
        maxTeamSize: 1,
        createdById: 'admin_owner',
        registrationStart: new Date(now.getTime() - 10 * 86_400_000),
        registrationEnd: new Date(now.getTime() + 5 * 86_400_000),
        competitionStart: new Date(now.getTime() - 4 * 86_400_000),
        submissionEnd: new Date(now.getTime() + 6 * 86_400_000),
        judgingStart: new Date(now.getTime() + 7 * 86_400_000),
        judgingEnd: new Date(now.getTime() + 8 * 86_400_000),
        competitionEnd: new Date(now.getTime() + 9 * 86_400_000),
        publishedAt: new Date(now.getTime() - 10 * 86_400_000),
      },
    });

    const indReg = await prisma.competitionRegistration.create({
      data: {
        competitionId: comp1.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: 'talent_ind_1',
        status: CompetitionRegistrationStatus.REGISTERED,
        registeredAt: new Date(now.getTime() - 8 * 86_400_000),
      },
    });

    const team = await prisma.competitionTeam.create({
      data: {
        competitionId: comp1.id,
        name: 'Team Echo',
        normalizedName: 'team echo',
        leaderId: 'talent_team_lead',
        status: CompetitionTeamStatus.REGISTERED,
        registeredAt: new Date(now.getTime() - 8 * 86_400_000),
      },
    });
    await prisma.competitionTeamMember.create({
      data: {
        teamId: team.id,
        competitionId: comp1.id,
        userId: 'talent_team_lead',
        role: CompetitionTeamMemberRole.LEADER,
        status: CompetitionTeamMemberStatus.ACCEPTED,
        invitedAt: now,
        respondedAt: now,
      },
    });
    const teamReg = await prisma.competitionRegistration.create({
      data: {
        competitionId: comp1.id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: team.id,
        status: CompetitionRegistrationStatus.REGISTERED,
        registeredAt: new Date(now.getTime() - 8 * 86_400_000),
      },
    });

    const reopenTarget = new Date(now.getTime() + 12 * 3600_000);
    await prisma.competitionSubmission.create({
      data: {
        id: 'sub_list_1',
        competitionId: comp1.id,
        registrationId: indReg.id,
        createdById: 'talent_ind_1',
        submittedById: 'talent_ind_1',
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Solo Entry',
        summary: 'Solo summary',
        currentVersion: 1,
        submittedAt: new Date(now.getTime() - 2 * 86_400_000),
        createdAt: new Date(now.getTime() - 2 * 86_400_000),
      },
    });
    await prisma.competitionSubmission.create({
      data: {
        id: 'sub_list_2',
        competitionId: comp1.id,
        registrationId: teamReg.id,
        createdById: 'talent_team_lead',
        status: CompetitionSubmissionStatus.DRAFT,
        title: 'Team Reopened Entry',
        summary: 'Team summary',
        currentVersion: 1,
        reopenUntil: reopenTarget,
        createdAt: new Date(now.getTime() - 1 * 86_400_000),
      },
    });

    // Cross-owner denied
    await assert.rejects(
      () => controller.listCompetitionSubmissions(otherAdminSession, comp1.id, {}),
      ForbiddenException,
    );

    // Non-existent competition -> 404
    await assert.rejects(
      () => controller.listCompetitionSubmissions(superAdminSession, 'comp_missing_123', {}),
      NotFoundException,
    );

    // Creator can list all with deterministic order (createdAt desc -> sub_list_2 then sub_list_1)
    const ownerRes = await controller.listCompetitionSubmissions(ownerSession, comp1.id, {});
    assert.equal(ownerRes.data.competition.id, comp1.id);
    assert.equal(ownerRes.data.competition.status, CompetitionStatus.PUBLISHED);
    assert.equal(ownerRes.data.competition.judgingStart, comp1.judgingStart.toISOString());
    assert.equal(ownerRes.data.pagination.total, 2);
    assert.equal(ownerRes.data.pagination.totalPages, 1);
    assert.deepEqual(
      ownerRes.data.submissions.map((s) => s.id),
      ['sub_list_2', 'sub_list_1'],
    );

    const teamItem = ownerRes.data.submissions[0];
    assert.equal(teamItem.registration.registrationType, CompetitionRegistrationType.TEAM);
    assert.equal(teamItem.registration.team.name, 'Team Echo');
    assert.equal(teamItem.registration.participant, null);
    assert.equal(teamItem.reopenUntil, reopenTarget.toISOString());

    const indItem = ownerRes.data.submissions[1];
    assert.equal(indItem.registration.registrationType, CompetitionRegistrationType.INDIVIDUAL);
    assert.equal(indItem.registration.participant.username, 'indone');
    assert.equal(indItem.registration.participant.displayName, 'Solo Artist One');
    assert.equal(indItem.registration.team, null);
    assert.equal(JSON.stringify(ownerRes.data).includes('@private-email.test'), false);
    assert.equal(JSON.stringify(ownerRes.data).includes('Secret FullName'), false);

    // Super admin (manage_all) can access another creator's competition
    const superRes = await controller.listCompetitionSubmissions(superAdminSession, comp1.id, {
      status: CompetitionSubmissionStatus.SUBMITTED,
    });
    assert.equal(superRes.data.submissions.length, 1);
    assert.equal(superRes.data.submissions[0].id, 'sub_list_1');

    // Pagination (page=2, limit=1)
    const page2 = await controller.listCompetitionSubmissions(ownerSession, comp1.id, {
      page: 2,
      limit: 1,
    });
    assert.equal(page2.data.pagination.page, 2);
    assert.equal(page2.data.pagination.limit, 1);
    assert.equal(page2.data.pagination.total, 2);
    assert.equal(page2.data.pagination.totalPages, 2);
    assert.deepEqual(
      page2.data.submissions.map((s) => s.id),
      ['sub_list_1'],
    );

    // Empty competition
    const emptyRes = await controller.listCompetitionSubmissions(ownerSession, emptyComp.id, {});
    assert.deepEqual(emptyRes.data.submissions, []);
    assert.equal(emptyRes.data.pagination.total, 0);
    assert.equal(emptyRes.data.pagination.totalPages, 0);
  } finally {
    await cleanup();
  }
});
