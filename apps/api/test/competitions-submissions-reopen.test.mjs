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
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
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
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { CompetitionEligibilityService } from '../dist/competitions/competition-eligibility.service.js';
import { CompetitionsAdminController } from '../dist/competitions/competitions-admin.controller.js';
import { CompetitionsAdminService } from '../dist/competitions/competitions-admin.service.js';
import { CompetitionsSubmissionsService } from '../dist/competitions/competitions-submissions.service.js';
import { ReopenSubmissionDto } from '../dist/competitions/dto/reopen-submission.dto.js';
import { MediaService } from '../dist/media/media.service.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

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

  const dbName = `talent_hunt_test_617d2a_${crypto.randomBytes(4).toString('hex')}`;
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

test('ReopenSubmissionDto and RBAC guards enforce validation, timezone, and role restrictions', async () => {
  const valid = await pipe.transform(
    {
      reason: '  Participant uploaded corrupted file  ',
      reopenUntil: '2026-12-25T17:30:00+05:30',
    },
    { type: 'body', metatype: ReopenSubmissionDto },
  );
  assert.equal(valid.reason, 'Participant uploaded corrupted file');
  assert.equal(valid.reopenUntil, '2026-12-25T17:30:00+05:30');

  // Missing / whitespace-only / oversized reason
  await assert.rejects(() =>
    pipe.transform(
      { reopenUntil: '2026-12-25T12:00:00Z' },
      { type: 'body', metatype: ReopenSubmissionDto },
    ),
  );
  await assert.rejects(() =>
    pipe.transform(
      { reason: '   ', reopenUntil: '2026-12-25T12:00:00Z' },
      { type: 'body', metatype: ReopenSubmissionDto },
    ),
  );
  await assert.rejects(() =>
    pipe.transform(
      { reason: 'a'.repeat(501), reopenUntil: '2026-12-25T12:00:00Z' },
      { type: 'body', metatype: ReopenSubmissionDto },
    ),
  );

  // Missing / invalid / no-timezone reopenUntil & unknown fields
  await assert.rejects(() =>
    pipe.transform({ reason: 'Valid reason' }, { type: 'body', metatype: ReopenSubmissionDto }),
  );
  await assert.rejects(() =>
    pipe.transform(
      { reason: 'Valid reason', reopenUntil: 'not-a-date' },
      { type: 'body', metatype: ReopenSubmissionDto },
    ),
  );
  await assert.rejects(() =>
    pipe.transform(
      { reason: 'Valid reason', reopenUntil: '2026-12-25T12:00:00' },
      { type: 'body', metatype: ReopenSubmissionDto },
    ),
  );
  await assert.rejects(() =>
    pipe.transform(
      { reason: 'Valid reason', reopenUntil: '2026-12-25T12:00:00Z', extra: 'nope' },
      { type: 'body', metatype: ReopenSubmissionDto },
    ),
  );

  // Guards check
  const reflector = new Reflector();
  const rbacGuard = new RbacGuard(reflector, new RbacService(null));
  const sessionGuard = new SessionAuthGuard({
    resolveUserFromRequest: async () => null,
    getCookieConfig: () => ({ name: 'th_sid', options: {} }),
  });
  const handler = CompetitionsAdminController.prototype.reopenSubmission;

  await assert.rejects(
    () =>
      sessionGuard.canActivate({
        switchToHttp: () => ({
          getRequest: () => ({ headers: {}, cookies: {} }),
          getResponse: () => ({ clearCookie: () => {} }),
        }),
      }),
    UnauthorizedException,
  );

  assert.throws(
    () =>
      rbacGuard.canActivate({
        getClass: () => CompetitionsAdminController,
        getHandler: () => handler,
        switchToHttp: () => ({
          getRequest: () => ({
            authUser: {
              id: 'u_talent',
              roles: [UserRole.TALENT],
              permissions: ['competition:participate'],
            },
          }),
        }),
      }),
    ForbiddenException,
  );
});

test('Admin submission reopening lifecycle, ownership, integrity, and concurrency (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();

  try {
    const eligibilityService = new CompetitionEligibilityService(prisma);
    const mediaService = new MediaService(
      prisma,
      { get: () => undefined },
      { deleteAsset: async () => {} },
    );
    const submissionsService = new CompetitionsSubmissionsService(
      prisma,
      eligibilityService,
      mediaService,
    );
    const adminService = new CompetitionsAdminService(prisma);
    const controller = new CompetitionsAdminController(adminService, submissionsService);

    await prisma.user.createMany({
      data: [
        {
          id: 'admin_1',
          fullName: 'Admin One',
          email: 'admin1@example.test',
          passwordHash: 'hash_placeholder',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'admin_2',
          fullName: 'Admin Two',
          email: 'admin2@example.test',
          passwordHash: 'hash_placeholder',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'super_admin_1',
          fullName: 'Super Admin',
          email: 'super@example.test',
          passwordHash: 'hash_placeholder',
          role: UserRole.SUPER_ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'talent_1',
          fullName: 'Talent One',
          email: 'talent1@example.test',
          passwordHash: 'hash_placeholder',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'talent_2',
          fullName: 'Talent Two',
          email: 'talent2@example.test',
          passwordHash: 'hash_placeholder',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
      ],
    });

    const admin1Auth = {
      id: 'admin_1',
      email: 'admin1@example.test',
      fullName: 'Admin One',
      roles: [UserRole.ADMIN],
      permissions: ['admin:access', 'competition:manage'],
    };
    const admin2Auth = {
      id: 'admin_2',
      email: 'admin2@example.test',
      fullName: 'Admin Two',
      roles: [UserRole.ADMIN],
      permissions: ['admin:access', 'competition:manage'],
    };
    const superAdminAuth = {
      id: 'super_admin_1',
      email: 'super@example.test',
      fullName: 'Super Admin',
      roles: [UserRole.SUPER_ADMIN],
      permissions: ['admin:access', 'competition:manage', 'competition:manage_all'],
    };

    const now = Date.now();
    const hour = 60 * 60 * 1000;
    const day = 24 * hour;
    const fixedNow = new Date(now);
    const validReopenUntil = new Date(now + 12 * hour).toISOString();

    const compPublished = await prisma.competition.create({
      data: {
        id: 'comp_reopen_pub',
        slug: 'reopen-pub-comp',
        title: 'Reopen Pub Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.BOTH,
        minTeamSize: 2,
        maxTeamSize: 4,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'admin_1',
        registrationStart: new Date(now - 5 * day),
        registrationEnd: new Date(now - 2 * day),
        competitionStart: new Date(now - 4 * day),
        submissionEnd: new Date(now - 1 * day),
        judgingStart: new Date(now + 2 * day),
        judgingEnd: new Date(now + 4 * day),
        competitionEnd: new Date(now + 5 * day),
      },
    });

    const compJudgingStarted = await prisma.competition.create({
      data: {
        id: 'comp_reopen_judg',
        slug: 'reopen-judg-comp',
        title: 'Reopen Judging Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'admin_1',
        registrationStart: new Date(now - 10 * day),
        registrationEnd: new Date(now - 5 * day),
        competitionStart: new Date(now - 8 * day),
        submissionEnd: new Date(now - 2 * day),
        judgingStart: new Date(now - 1 * hour),
        judgingEnd: new Date(now + 2 * day),
        competitionEnd: new Date(now + 3 * day),
      },
    });

    const compDraft = await prisma.competition.create({
      data: {
        id: 'comp_reopen_draft',
        slug: 'reopen-draft-comp',
        title: 'Reopen Draft Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.DRAFT,
        createdById: 'admin_1',
        registrationStart: new Date(now + 1 * day),
        registrationEnd: new Date(now + 2 * day),
        competitionStart: new Date(now + 1 * day),
        submissionEnd: new Date(now + 3 * day),
        judgingStart: new Date(now + 4 * day),
        judgingEnd: new Date(now + 5 * day),
        competitionEnd: new Date(now + 6 * day),
      },
    });

    await prisma.mediaAsset.create({
      data: {
        id: 'asset_reopen_1',
        ownerId: 'talent_1',
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.PORTFOLIO_PHOTO,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/test/asset_reopen_1',
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/asset_reopen_1.png',
        mimeType: 'image/png',
        format: 'png',
        sizeBytes: 1024,
        status: MediaProcessingStatus.READY,
      },
    });

    const submittedAt = new Date(now - 30 * hour);
    const regSolo = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_reopen_solo',
        competitionId: compPublished.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: 'talent_1',
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const subSolo = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_reopen_solo',
        competitionId: compPublished.id,
        registrationId: regSolo.id,
        createdById: 'talent_1',
        submittedById: 'talent_1',
        submittedAt,
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Solo Submitted',
        summary: 'Solo Summary',
        currentVersion: 1,
      },
    });
    const verSolo = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_reopen_solo_1',
        submissionId: subSolo.id,
        versionNumber: 1,
        submittedByUserId: 'talent_1',
        title: 'Solo Submitted',
        summary: 'Solo Summary',
        externalLinksJson: [],
        mediaSnapshotJson: [{ mediaAssetId: 'asset_reopen_1', sortOrder: 0 }],
        submittedAt,
      },
    });
    await prisma.competitionSubmissionVersionMedia.create({
      data: {
        versionId: verSolo.id,
        mediaAssetId: 'asset_reopen_1',
        sortOrder: 0,
      },
    });

    // Team submission
    const team = await prisma.competitionTeam.create({
      data: {
        id: 'team_reopen_1',
        competitionId: compPublished.id,
        name: 'Reopen Team',
        normalizedName: 'reopen team',
        leaderId: 'talent_2',
        status: CompetitionTeamStatus.REGISTERED,
        registeredAt: new Date(now - 4 * day),
      },
    });
    await prisma.competitionTeamMember.create({
      data: {
        id: 'tm_reopen_1',
        teamId: team.id,
        competitionId: compPublished.id,
        userId: 'talent_2',
        role: CompetitionTeamMemberRole.LEADER,
        status: CompetitionTeamMemberStatus.ACCEPTED,
      },
    });
    const regTeam = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_reopen_team',
        competitionId: compPublished.id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: team.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const subTeam = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_reopen_team',
        competitionId: compPublished.id,
        registrationId: regTeam.id,
        createdById: 'talent_2',
        submittedById: 'talent_2',
        submittedAt,
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Team Submitted',
        summary: 'Team Summary',
        currentVersion: 1,
      },
    });

    // ADMIN2 attempting to reopen ADMIN1's competition rejected (403)
    await assert.rejects(
      () =>
        submissionsService.reopenSubmissionByAdmin(
          admin2Auth,
          compPublished.id,
          subSolo.id,
          { reason: 'Other admin', reopenUntil: validReopenUntil },
          fixedNow,
        ),
      ForbiddenException,
    );

    // SUPER_ADMIN without competition:manage_all attempting to reopen ADMIN1's competition rejected (403)
    const superAdminWithoutManageAll = {
      ...superAdminAuth,
      permissions: ['admin:access', 'competition:manage'],
    };
    await assert.rejects(
      () =>
        submissionsService.reopenSubmissionByAdmin(
          superAdminWithoutManageAll,
          compPublished.id,
          subSolo.id,
          { reason: 'Missing manage_all', reopenUntil: validReopenUntil },
          fixedNow,
        ),
      ForbiddenException,
    );

    // Deadline in past or > judgingStart rejected (400)
    await assert.rejects(
      () =>
        submissionsService.reopenSubmissionByAdmin(
          admin1Auth,
          compPublished.id,
          subSolo.id,
          { reason: 'Past', reopenUntil: new Date(now - 1000).toISOString() },
          fixedNow,
        ),
      BadRequestException,
    );
    await assert.rejects(
      () =>
        submissionsService.reopenSubmissionByAdmin(
          admin1Auth,
          compPublished.id,
          subSolo.id,
          {
            reason: 'After judgingStart',
            reopenUntil: new Date(compPublished.judgingStart.getTime() + 1000).toISOString(),
          },
          fixedNow,
        ),
      BadRequestException,
    );

    // Unpublished competition & judging already started rejected (409)
    const regDraftComp = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_reopen_draft_comp',
        competitionId: compDraft.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: 'talent_1',
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const subDraftComp = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_reopen_draft_comp',
        competitionId: compDraft.id,
        registrationId: regDraftComp.id,
        createdById: 'talent_1',
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Draft Comp Sub',
        summary: 'Summary',
        currentVersion: 1,
      },
    });
    await assert.rejects(
      () =>
        submissionsService.reopenSubmissionByAdmin(
          admin1Auth,
          compDraft.id,
          subDraftComp.id,
          { reason: 'Unpublished', reopenUntil: validReopenUntil },
          fixedNow,
        ),
      ConflictException,
    );

    const regJudg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_reopen_judg',
        competitionId: compJudgingStarted.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: 'talent_1',
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const subJudg = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_reopen_judg',
        competitionId: compJudgingStarted.id,
        registrationId: regJudg.id,
        createdById: 'talent_1',
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Judging Started Sub',
        summary: 'Summary',
        currentVersion: 1,
      },
    });
    await assert.rejects(
      () =>
        submissionsService.reopenSubmissionByAdmin(
          admin1Auth,
          compJudgingStarted.id,
          subJudg.id,
          { reason: 'Too late', reopenUntil: new Date(now + 1 * hour).toISOString() },
          fixedNow,
        ),
      ConflictException,
    );

    // Authorized ADMIN1 reopens solo submission via controller
    const reopenSoloRes = await controller.reopenSubmission(
      admin1Auth,
      compPublished.id,
      subSolo.id,
      { reason: 'Corrupted media upload', reopenUntil: validReopenUntil },
    );
    assert.equal(reopenSoloRes.success, true);
    assert.equal(reopenSoloRes.data.submission.status, CompetitionSubmissionStatus.DRAFT);
    assert.equal(reopenSoloRes.data.submission.currentVersion, 1);
    assert.equal(
      reopenSoloRes.data.submission.reopenUntil,
      new Date(validReopenUntil).toISOString(),
    );
    assert.equal(reopenSoloRes.data.submission.submittedAt, submittedAt.toISOString());

    // Historical version, version media, submittedById, and audit log preserved
    const dbSoloAfter = await prisma.competitionSubmission.findUnique({
      where: { id: subSolo.id },
      include: { versions: { include: { mediaAttachments: true } }, auditLogs: true },
    });
    assert.equal(dbSoloAfter?.submittedById, 'talent_1');
    assert.equal(dbSoloAfter?.versions.length, 1);
    assert.equal(dbSoloAfter?.versions[0].mediaAttachments.length, 1);
    assert.equal(dbSoloAfter?.auditLogs.length, 1);
    assert.equal(dbSoloAfter?.auditLogs[0].action, CompetitionSubmissionAuditAction.REOPENED);
    assert.equal(dbSoloAfter?.auditLogs[0].reason, 'Corrupted media upload');

    // Second reopen attempt on already-DRAFT rejected (409)
    await assert.rejects(
      () =>
        submissionsService.reopenSubmissionByAdmin(
          admin1Auth,
          compPublished.id,
          subSolo.id,
          { reason: 'Duplicate', reopenUntil: validReopenUntil },
          fixedNow,
        ),
      ConflictException,
    );

    // SUPER_ADMIN reopens ADMIN1's team submission (200) + concurrent reopen only allows 1
    const [r1, r2] = await Promise.allSettled([
      submissionsService.reopenSubmissionByAdmin(
        superAdminAuth,
        compPublished.id,
        subTeam.id,
        { reason: 'Team reopen A', reopenUntil: validReopenUntil },
        fixedNow,
      ),
      submissionsService.reopenSubmissionByAdmin(
        superAdminAuth,
        compPublished.id,
        subTeam.id,
        { reason: 'Team reopen B', reopenUntil: validReopenUntil },
        fixedNow,
      ),
    ]);
    assert.equal([r1, r2].filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal([r1, r2].filter((r) => r.status === 'rejected').length, 1);

    // LOCKED & DISQUALIFIED submissions rejected (409)
    await prisma.competitionSubmission.update({
      where: { id: subSolo.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        currentVersion: verSolo.versionNumber,
        lockedAt: new Date(),
        lockedVersionId: verSolo.id,
        lockedById: null,
      },
    });
    await assert.rejects(
      () =>
        submissionsService.reopenSubmissionByAdmin(
          admin1Auth,
          compPublished.id,
          subSolo.id,
          { reason: 'Locked', reopenUntil: validReopenUntil },
          fixedNow,
        ),
      ConflictException,
    );

    await prisma.competitionSubmission.update({
      where: { id: subSolo.id },
      data: { status: CompetitionSubmissionStatus.DISQUALIFIED, disqualifiedAt: new Date() },
    });
    await assert.rejects(
      () =>
        submissionsService.reopenSubmissionByAdmin(
          admin1Auth,
          compPublished.id,
          subSolo.id,
          { reason: 'Disqualified', reopenUntil: validReopenUntil },
          fixedNow,
        ),
      ConflictException,
    );

    // Audit failure rolls back state change
    const rollbackPrisma = {
      $transaction: async (fn) =>
        prisma.$transaction(async (tx) => {
          const proxyTx = new Proxy(tx, {
            get(target, prop) {
              if (prop === 'competitionSubmissionAuditLog') {
                return {
                  create: async () => {
                    throw new Error('Simulated audit failure');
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
    await prisma.competitionSubmission.update({
      where: { id: subSolo.id },
      data: {
        status: CompetitionSubmissionStatus.SUBMITTED,
        reopenUntil: null,
        disqualifiedAt: null,
      },
    });
    await assert.rejects(
      () =>
        rollbackService.reopenSubmissionByAdmin(
          admin1Auth,
          compPublished.id,
          subSolo.id,
          { reason: 'Rollback check', reopenUntil: validReopenUntil },
          fixedNow,
        ),
      /Simulated audit failure/,
    );
    const afterRollback = await prisma.competitionSubmission.findUnique({
      where: { id: subSolo.id },
    });
    assert.equal(afterRollback?.status, CompetitionSubmissionStatus.SUBMITTED);
    assert.equal(afterRollback?.reopenUntil, null);

    // Reopen racing with competition cancellation is serialized safely
    const [cancelRace, reopenRace] = await Promise.allSettled([
      adminService.cancelCompetition(admin1Auth, compPublished.id, { reason: 'Cancel race' }),
      submissionsService.reopenSubmissionByAdmin(
        admin1Auth,
        compPublished.id,
        subSolo.id,
        { reason: 'Race with cancel', reopenUntil: validReopenUntil },
        fixedNow,
      ),
    ]);
    assert.equal(cancelRace.status, 'fulfilled');
    if (reopenRace.status === 'fulfilled') {
      assert.equal(reopenRace.value.submission.status, CompetitionSubmissionStatus.DRAFT);
    } else {
      assert.ok(reopenRace.reason instanceof ConflictException);
    }
  } finally {
    await cleanup();
  }
});
