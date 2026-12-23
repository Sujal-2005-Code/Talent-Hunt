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
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  CompetitionJudgeStatus,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionStatus,
  JudgeConflictDeclarationStatus,
  JudgingAuditAction,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  PrismaClient,
  SubmissionJudgeAssignmentStatus,
  SubmissionScoreRevisionStatus,
  SubmissionScoreRevisionType,
  UserRole,
} from '@prisma/client';
import { OriginCsrfGuard } from '../dist/auth/origin-csrf.guard.js';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { CompetitionEligibilityService } from '../dist/competitions/competition-eligibility.service.js';
import { CompetitionsJudgingController } from '../dist/competitions/competitions-judging.controller.js';
import { CompetitionsJudgingService } from '../dist/competitions/competitions-judging.service.js';
import { UpsertScoreDraftDto } from '../dist/competitions/dto/upsert-score-draft.dto.js';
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

  const dbName = `talent_hunt_test_617f4a_${crypto.randomBytes(4).toString('hex')}`;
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
    getClass: () => CompetitionsJudgingController,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({}),
    }),
  };
}

test('Score draft DTO validation, auth/RBAC, and CSRF guards enforce strict rules', async () => {
  await assert.rejects(
    () =>
      pipe.transform(
        { items: [{ criterionId: 'crit_valid_1', rawScore: -1 }] },
        { type: 'body', metatype: UpsertScoreDraftDto },
      ),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      pipe.transform(
        { items: [{ criterionId: 'crit_valid_1', rawScore: 5, extraField: true }] },
        { type: 'body', metatype: UpsertScoreDraftDto },
      ),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      pipe.transform(
        { items: [{ criterionId: 'crit_valid_1', rawScore: 5, comment: 'x'.repeat(1001) }] },
        { type: 'body', metatype: UpsertScoreDraftDto },
      ),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      pipe.transform(
        { overallComment: 'y'.repeat(2001) },
        { type: 'body', metatype: UpsertScoreDraftDto },
      ),
    BadRequestException,
  );

  const validDto = await pipe.transform(
    {
      overallComment: '  Overall draft note  ',
      items: [{ criterionId: 'crit_valid_1', rawScore: 8.5, comment: '  Good work  ' }],
    },
    { type: 'body', metatype: UpsertScoreDraftDto },
  );
  assert.equal(validDto.overallComment, 'Overall draft note');
  assert.equal(validDto.items?.[0].comment, 'Good work');

  const reflector = new Reflector();
  const sessionGuard = new SessionAuthGuard({
    getCookieConfig: () => ({ cookieName: 'th_session' }),
    validateSession: async () => null,
  });
  const rbacGuard = new RbacGuard(reflector, new RbacService());

  const putHandler = CompetitionsJudgingController.prototype.upsertScoreDraft;
  const guards = Reflect.getMetadata('__guards__', putHandler) ?? [];
  assert.ok(guards.includes(OriginCsrfGuard));

  await assert.rejects(
    () =>
      sessionGuard.canActivate(
        makeGuardContext(putHandler, {
          headers: {},
          cookies: {},
        }),
      ),
    UnauthorizedException,
  );

  assert.throws(
    () =>
      rbacGuard.canActivate(
        makeGuardContext(putHandler, {
          authUser: {
            id: 'talent_1',
            roles: [UserRole.TALENT],
            permissions: ['competition:participate'],
          },
        }),
      ),
    ForbiddenException,
  );

  assert.throws(
    () =>
      rbacGuard.canActivate(
        makeGuardContext(putHandler, {
          authUser: {
            id: 'judge_view_only',
            roles: [UserRole.JUDGE],
            permissions: ['competition:view_assigned'],
          },
        }),
      ),
    ForbiddenException,
  );

  assert.equal(
    rbacGuard.canActivate(
      makeGuardContext(putHandler, {
        authUser: {
          id: 'judge_1',
          roles: [UserRole.JUDGE],
          permissions: ['competition:view_assigned', 'competition:score_assigned'],
        },
      }),
    ),
    true,
  );
});

test('Judge score draft API enforces locked-version isolation, draft updates, conflicts, finalization lock, concurrency, and rollback (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();
  try {
    const eligibilityService = new CompetitionEligibilityService(prisma);
    const service = new CompetitionsJudgingService(prisma, eligibilityService);
    const controller = new CompetitionsJudgingController(service);

    await prisma.user.createMany({
      data: [
        {
          id: 'adm_sd_1',
          fullName: 'Score Draft Admin',
          email: 'adm-sd@example.test',
          passwordHash: 'hash',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_sd_1',
          fullName: 'Talent SD 1',
          email: 'tal-sd1@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_sd_2',
          fullName: 'Talent SD 2',
          email: 'tal-sd2@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_sd_1',
          fullName: 'Judge SD 1',
          email: 'judge-sd1@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_sd_2',
          fullName: 'Judge SD 2',
          email: 'judge-sd2@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_sd_unassigned',
          fullName: 'Judge Unassigned',
          email: 'judge-sd-un@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
      ],
    });

    const judge1Auth = {
      id: 'judge_sd_1',
      email: 'judge-sd1@example.test',
      fullName: 'Judge SD 1',
      roles: [UserRole.JUDGE],
      permissions: ['competition:view_assigned', 'competition:score_assigned'],
    };
    const judge2Auth = {
      id: 'judge_sd_2',
      email: 'judge-sd2@example.test',
      fullName: 'Judge SD 2',
      roles: [UserRole.JUDGE],
      permissions: ['competition:view_assigned', 'competition:score_assigned'],
    };
    const unassignedAuth = {
      id: 'judge_sd_unassigned',
      email: 'judge-sd-un@example.test',
      fullName: 'Judge Unassigned',
      roles: [UserRole.JUDGE],
      permissions: ['competition:view_assigned', 'competition:score_assigned'],
    };

    const baseTime = new Date('2026-12-20T12:00:00.000Z').getTime();
    const hour = 60 * 60 * 1000;
    const day = 24 * hour;
    const judgingStart = new Date(baseTime + 5 * day);
    const judgingEnd = new Date(baseTime + 7 * day);
    const duringJudging = new Date(judgingStart.getTime() + hour);
    const afterJudgingEnd = new Date(judgingEnd.getTime() + hour);

    const comp1 = await prisma.competition.create({
      data: {
        id: 'comp_sd_1',
        slug: 'score-draft-comp-1',
        title: 'Score Draft Comp 1',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_sd_1',
        registrationStart: new Date(baseTime),
        registrationEnd: new Date(baseTime + 2 * day),
        competitionStart: new Date(baseTime + 1 * day),
        submissionEnd: new Date(baseTime + 4 * day),
        judgingStart,
        judgingEnd,
        competitionEnd: new Date(baseTime + 8 * day),
      },
    });
    const comp2 = await prisma.competition.create({
      data: {
        id: 'comp_sd_2',
        slug: 'score-draft-comp-2',
        title: 'Score Draft Comp 2',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_sd_1',
        registrationStart: new Date(baseTime),
        registrationEnd: new Date(baseTime + 2 * day),
        competitionStart: new Date(baseTime + 1 * day),
        submissionEnd: new Date(baseTime + 4 * day),
        judgingStart,
        judgingEnd,
        competitionEnd: new Date(baseTime + 8 * day),
      },
    });

    await prisma.evaluationCriterion.createMany({
      data: [
        {
          id: 'crit_sd_1',
          competitionId: comp1.id,
          name: 'Technique',
          maxScore: 10,
          weightBps: 6000,
          sortOrder: 0,
          isRequired: true,
          isActive: true,
        },
        {
          id: 'crit_sd_2',
          competitionId: comp1.id,
          name: 'Presentation',
          maxScore: 20,
          weightBps: 4000,
          sortOrder: 1,
          isRequired: true,
          isActive: true,
        },
        {
          id: 'crit_sd_inactive',
          competitionId: comp1.id,
          name: 'Inactive',
          maxScore: 10,
          weightBps: 100,
          sortOrder: 2,
          isRequired: false,
          isActive: false,
        },
        {
          id: 'crit_sd_foreign',
          competitionId: comp2.id,
          name: 'Foreign',
          maxScore: 10,
          weightBps: 10000,
          sortOrder: 0,
          isRequired: true,
          isActive: true,
        },
      ],
    });

    await prisma.competitionRegistration.createMany({
      data: [
        {
          id: 'reg_sd_1',
          competitionId: comp1.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: 'tal_sd_1',
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        {
          id: 'reg_sd_2',
          competitionId: comp1.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: 'tal_sd_2',
          status: CompetitionRegistrationStatus.REGISTERED,
        },
      ],
    });

    const asset1 = await prisma.mediaAsset.create({
      data: {
        id: 'asset_sd_1',
        ownerId: 'tal_sd_1',
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.PORTFOLIO_ARTWORK,
        provider: 'cloudinary',
        providerAssetId: 'talent-hunt/test/asset_sd_1',
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/asset_sd_1.png',
        mimeType: 'image/png',
        format: 'png',
        sizeBytes: 2048,
        status: MediaProcessingStatus.READY,
      },
    });

    const sub1 = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_sd_1',
        competitionId: comp1.id,
        registrationId: 'reg_sd_1',
        createdById: 'tal_sd_1',
        submittedById: 'tal_sd_1',
        submittedAt: new Date(baseTime + 3 * day),
        status: CompetitionSubmissionStatus.SUBMITTED,
        // Deliberately different mutable title to prove judging returns lockedVersion content
        title: 'MUTABLE DRAFT TITLE SHOULD NOT APPEAR',
        summary: 'MUTABLE DRAFT SUMMARY',
        currentVersion: 1,
      },
    });
    const sub2 = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_sd_2',
        competitionId: comp1.id,
        registrationId: 'reg_sd_2',
        createdById: 'tal_sd_2',
        submittedById: 'tal_sd_2',
        submittedAt: new Date(baseTime + 3 * day),
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Entry Two',
        summary: 'Summary Two',
        currentVersion: 1,
      },
    });

    const ver1 = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_sd_1',
        submissionId: sub1.id,
        versionNumber: 1,
        title: 'Locked Version Title 1',
        summary: 'Locked Version Summary 1',
        description: 'Locked Description 1',
        externalLinksJson: ['https://example.com/locked'],
        mediaSnapshotJson: [{ mediaAssetId: asset1.id, sortOrder: 0 }],
        submittedByUserId: 'tal_sd_1',
        submittedAt: new Date(baseTime + 3 * day),
      },
    });
    await prisma.competitionSubmissionVersionMedia.create({
      data: {
        versionId: ver1.id,
        mediaAssetId: asset1.id,
        sortOrder: 0,
      },
    });
    const ver2 = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_sd_2',
        submissionId: sub2.id,
        versionNumber: 1,
        title: 'Locked Version Title 2',
        summary: 'Locked Version Summary 2',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'tal_sd_2',
        submittedAt: new Date(baseTime + 3 * day),
      },
    });

    await prisma.competitionSubmission.update({
      where: { id: sub1.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: judgingStart,
        lockedVersionId: ver1.id,
        lockedById: 'adm_sd_1',
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: sub2.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: judgingStart,
        lockedVersionId: ver2.id,
        lockedById: 'adm_sd_1',
      },
    });

    await prisma.competitionJudge.createMany({
      data: [
        { id: 'cj_sd_1', competitionId: comp1.id, userId: 'judge_sd_1', assignedById: 'adm_sd_1' },
        { id: 'cj_sd_2', competitionId: comp1.id, userId: 'judge_sd_2', assignedById: 'adm_sd_1' },
        {
          id: 'cj_sd_unassigned',
          competitionId: comp1.id,
          userId: 'judge_sd_unassigned',
          assignedById: 'adm_sd_1',
        },
      ],
    });

    await prisma.submissionJudgeAssignment.createMany({
      data: [
        {
          id: 'asg_sd_1_sub1',
          competitionId: comp1.id,
          submissionId: sub1.id,
          competitionJudgeId: 'cj_sd_1',
          status: SubmissionJudgeAssignmentStatus.ASSIGNED,
          assignedById: 'adm_sd_1',
        },
        {
          id: 'asg_sd_2_sub1',
          competitionId: comp1.id,
          submissionId: sub1.id,
          competitionJudgeId: 'cj_sd_2',
          status: SubmissionJudgeAssignmentStatus.ASSIGNED,
          assignedById: 'adm_sd_1',
        },
        {
          id: 'asg_sd_1_sub2_removed',
          competitionId: comp1.id,
          submissionId: sub2.id,
          competitionJudgeId: 'cj_sd_1',
          status: SubmissionJudgeAssignmentStatus.REMOVED,
          assignedById: 'adm_sd_1',
        },
      ],
    });

    // 1, 2, 4. Assigned judge lists only eligible assigned submissions with exact lockedVersion content
    const list1 = await service.listAssignedSubmissions(judge1Auth, comp1.slug, duringJudging);
    assert.equal(list1.submissions.length, 1);
    assert.equal(list1.submissions[0].submissionId, sub1.id);
    assert.equal(list1.submissions[0].lockedVersion.title, 'Locked Version Title 1');
    assert.equal(list1.submissions[0].lockedVersion.media.length, 1);
    assert.equal(list1.submissions[0].lockedVersion.media[0].mediaAssetId, asset1.id);
    assert.equal(list1.submissions[0].scoreStatus, 'NONE');

    // Unassigned judge gets empty list and ForbiddenException on detail/write
    const listUnassigned = await service.listAssignedSubmissions(
      unassignedAuth,
      comp1.slug,
      duringJudging,
    );
    assert.equal(listUnassigned.submissions.length, 0);
    await assert.rejects(
      () => service.getAssignedSubmission(unassignedAuth, comp1.slug, sub1.id, duringJudging),
      ForbiddenException,
    );
    await assert.rejects(
      () =>
        service.upsertScoreDraft(
          unassignedAuth,
          comp1.slug,
          sub1.id,
          { items: [{ criterionId: 'crit_sd_1', rawScore: 5 }] },
          duringJudging,
        ),
      ForbiddenException,
    );

    // Removed assignment cannot access sub2
    await assert.rejects(
      () => service.getAssignedSubmission(judge1Auth, comp1.slug, sub2.id, duringJudging),
      ForbiddenException,
    );

    // 5, 7. Incomplete draft creation succeeds, creates no revision, writes SCORE_DRAFT_CREATED
    const draft1 = await service.upsertScoreDraft(
      judge1Auth,
      comp1.slug,
      sub1.id,
      {
        overallComment: 'Initial draft note',
        items: [{ criterionId: 'crit_sd_1', rawScore: 8.5, comment: 'Solid technique' }],
      },
      duringJudging,
    );
    assert.equal(draft1.submission.scoreStatus, 'DRAFT');
    assert.equal(draft1.submission.hasDraft, true);
    assert.equal(draft1.submission.isFinalized, false);
    assert.equal(draft1.submission.assignmentStatus, SubmissionJudgeAssignmentStatus.IN_PROGRESS);
    assert.equal(draft1.submission.score?.items.length, 1);
    assert.equal(draft1.submission.score?.items[0].rawScore, 8.5);
    assert.equal(
      await prisma.submissionScoreRevision.count({
        where: { submissionScoreId: draft1.submission.score?.id },
      }),
      0,
    );

    // 3. Judge 2 cannot see Judge 1's draft score
    const j2View = await service.getAssignedSubmission(
      judge2Auth,
      comp1.slug,
      sub1.id,
      duringJudging,
    );
    assert.equal(j2View.submission.scoreStatus, 'NONE');
    assert.equal(j2View.submission.score, null);

    // 6. Valid draft update
    const draft2 = await service.upsertScoreDraft(
      judge1Auth,
      comp1.slug,
      sub1.id,
      {
        items: [{ criterionId: 'crit_sd_2', rawScore: 17, comment: 'Clear presentation' }],
      },
      duringJudging,
    );
    assert.equal(draft2.submission.score?.items.length, 2);

    // 8, 9, 10, 11. Validation rejections (empty, duplicate, out-of-bounds, inactive, foreign)
    await assert.rejects(
      () => service.upsertScoreDraft(judge1Auth, comp1.slug, sub1.id, {}, duringJudging),
      BadRequestException,
    );
    await assert.rejects(
      () =>
        service.upsertScoreDraft(
          judge1Auth,
          comp1.slug,
          sub1.id,
          {
            items: [
              { criterionId: 'crit_sd_1', rawScore: 5 },
              { criterionId: 'crit_sd_1', rawScore: 6 },
            ],
          },
          duringJudging,
        ),
      BadRequestException,
    );
    await assert.rejects(
      () =>
        service.upsertScoreDraft(
          judge1Auth,
          comp1.slug,
          sub1.id,
          { items: [{ criterionId: 'crit_sd_1', rawScore: 11 }] },
          duringJudging,
        ),
      BadRequestException,
    );
    await assert.rejects(
      () =>
        service.upsertScoreDraft(
          judge1Auth,
          comp1.slug,
          sub1.id,
          { items: [{ criterionId: 'crit_sd_inactive', rawScore: 5 }] },
          duringJudging,
        ),
      BadRequestException,
    );
    await assert.rejects(
      () =>
        service.upsertScoreDraft(
          judge1Auth,
          comp1.slug,
          sub1.id,
          { items: [{ criterionId: 'crit_sd_foreign', rawScore: 5 }] },
          duringJudging,
        ),
      BadRequestException,
    );

    // 18. Concurrent draft updates on Judge 2 serialize and preserve both items
    const [concA, concB] = await Promise.allSettled([
      service.upsertScoreDraft(
        judge2Auth,
        comp1.slug,
        sub1.id,
        { items: [{ criterionId: 'crit_sd_1', rawScore: 9 }] },
        duringJudging,
      ),
      service.upsertScoreDraft(
        judge2Auth,
        comp1.slug,
        sub1.id,
        { items: [{ criterionId: 'crit_sd_2', rawScore: 18 }] },
        duringJudging,
      ),
    ]);
    assert.equal(concA.status, 'fulfilled');
    assert.equal(concB.status, 'fulfilled');
    const j2AfterConc = await service.getAssignedSubmission(
      judge2Auth,
      comp1.slug,
      sub1.id,
      duringJudging,
    );
    assert.equal(j2AfterConc.submission.score?.items.length, 2);

    // 19. Audit failure rolls back draft mutation
    const rollbackPrisma = {
      $transaction: async (fn) =>
        prisma.$transaction(async (tx) => {
          const proxyTx = new Proxy(tx, {
            get(target, prop) {
              if (prop === 'judgingAuditLog') {
                return {
                  create: async () => {
                    throw new Error('Simulated draft audit failure');
                  },
                };
              }
              return Reflect.get(target, prop);
            },
          });
          return fn(proxyTx);
        }),
    };
    const rollbackService = new CompetitionsJudgingService(rollbackPrisma, eligibilityService);
    await assert.rejects(
      () =>
        rollbackService.upsertScoreDraft(
          judge1Auth,
          comp1.slug,
          sub1.id,
          { items: [{ criterionId: 'crit_sd_1', rawScore: 1 }] },
          duringJudging,
        ),
      /Simulated draft audit failure/,
    );
    const j1AfterRollback = await service.getAssignedSubmission(
      judge1Auth,
      comp1.slug,
      sub1.id,
      duringJudging,
    );
    assert.equal(
      j1AfterRollback.submission.score?.items.find((i) => i.criterionId === 'crit_sd_1')?.rawScore,
      8.5,
    );

    // 13. Pending conflict immediately blocks reads and writes
    const conflict = await prisma.judgeConflictDeclaration.create({
      data: {
        competitionId: comp1.id,
        submissionId: sub1.id,
        assignmentId: 'asg_sd_1_sub1',
        judgeId: 'cj_sd_1',
        reason: 'Pending conflict check',
        status: JudgeConflictDeclarationStatus.PENDING_REVIEW,
      },
    });
    const listDuringConflict = await service.listAssignedSubmissions(
      judge1Auth,
      comp1.slug,
      duringJudging,
    );
    assert.equal(listDuringConflict.submissions.length, 0);
    await assert.rejects(
      () => service.getAssignedSubmission(judge1Auth, comp1.slug, sub1.id, duringJudging),
      ForbiddenException,
    );
    await assert.rejects(
      () =>
        service.upsertScoreDraft(
          judge1Auth,
          comp1.slug,
          sub1.id,
          { items: [{ criterionId: 'crit_sd_1', rawScore: 7 }] },
          duringJudging,
        ),
      ForbiddenException,
    );
    await prisma.judgeConflictDeclaration.update({
      where: { id: conflict.id },
      data: { status: JudgeConflictDeclarationStatus.CLEARED },
    });

    // 16. Post-judgingEnd access rejected
    await assert.rejects(
      () => service.listAssignedSubmissions(judge1Auth, comp1.slug, afterJudgingEnd),
      ConflictException,
    );
    await assert.rejects(
      () =>
        service.upsertScoreDraft(
          judge1Auth,
          comp1.slug,
          sub1.id,
          { items: [{ criterionId: 'crit_sd_1', rawScore: 7 }] },
          afterJudgingEnd,
        ),
      ConflictException,
    );

    // 17. Finalized score cannot be modified (both service and DB trigger)
    await prisma.submissionScoreRevision.create({
      data: {
        id: 'rev_sd_1',
        submissionScoreId: draft1.submission.score.id,
        competitionId: comp1.id,
        revisionNumber: 1,
        revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
        status: SubmissionScoreRevisionStatus.FINALIZED,
        weightedScore: '85.0000',
        createdById: 'judge_sd_1',
      },
    });
    await assert.rejects(
      () =>
        service.upsertScoreDraft(
          judge1Auth,
          comp1.slug,
          sub1.id,
          { items: [{ criterionId: 'crit_sd_1', rawScore: 2 }] },
          duringJudging,
        ),
      ConflictException,
    );
    await assert.rejects(
      () =>
        prisma.submissionScoreDraftItem.updateMany({
          where: { submissionScoreId: draft1.submission.score.id },
          data: { rawScore: '2.00' },
        }),
      /cannot be modified after finalization/i,
    );

    // Verify controller wrapper
    assert.ok(controller);
    const auditActions = await prisma.judgingAuditLog.findMany({
      where: { competitionId: comp1.id },
      orderBy: { createdAt: 'asc' },
    });
    assert.ok(auditActions.some((a) => a.action === JudgingAuditAction.SCORE_DRAFT_CREATED));
    assert.ok(auditActions.some((a) => a.action === JudgingAuditAction.SCORE_DRAFT_UPDATED));
  } finally {
    await cleanup();
  }
});
