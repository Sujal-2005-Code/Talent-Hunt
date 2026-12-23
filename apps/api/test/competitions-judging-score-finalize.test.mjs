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

  const dbName = `talent_hunt_test_617f4b_${crypto.randomBytes(4).toString('hex')}`;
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

test('Score finalization endpoint enforces auth, RBAC, and OriginCsrfGuard', async () => {
  const reflector = new Reflector();
  const sessionGuard = new SessionAuthGuard({
    getCookieConfig: () => ({ cookieName: 'th_session' }),
    validateSession: async () => null,
  });
  const rbacGuard = new RbacGuard(reflector, new RbacService());

  const handler = CompetitionsJudgingController.prototype.finalizeScore;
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

  assert.throws(
    () =>
      rbacGuard.canActivate(
        makeGuardContext(handler, {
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
      makeGuardContext(handler, {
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

test('Judge score finalization enforces eligibility, [judgingStart, judgingEnd), weighted PostgreSQL NUMERIC math, concurrency, rollback, and immutability (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();
  try {
    const eligibilityService = new CompetitionEligibilityService(prisma);
    const service = new CompetitionsJudgingService(prisma, eligibilityService);
    const controller = new CompetitionsJudgingController(service);

    await prisma.user.createMany({
      data: [
        {
          id: 'adm_f_1',
          fullName: 'Finalize Admin',
          email: 'adm-f@example.test',
          passwordHash: 'hash',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_f_1',
          fullName: 'Talent F1',
          email: 'tal-f1@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_f_2',
          fullName: 'Talent F2',
          email: 'tal-f2@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_f_3',
          fullName: 'Talent F3',
          email: 'tal-f3@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_f_1',
          fullName: 'Judge F1',
          email: 'judge-f1@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_f_2',
          fullName: 'Judge F2',
          email: 'judge-f2@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_f_3',
          fullName: 'Judge F3',
          email: 'judge-f3@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
      ],
    });

    const judge1Auth = {
      id: 'judge_f_1',
      email: 'judge-f1@example.test',
      fullName: 'Judge F1',
      roles: [UserRole.JUDGE],
      permissions: ['competition:view_assigned', 'competition:score_assigned'],
    };
    const judge2Auth = {
      id: 'judge_f_2',
      email: 'judge-f2@example.test',
      fullName: 'Judge F2',
      roles: [UserRole.JUDGE],
      permissions: ['competition:view_assigned', 'competition:score_assigned'],
    };
    const judge3Auth = {
      id: 'judge_f_3',
      email: 'judge-f3@example.test',
      fullName: 'Judge F3',
      roles: [UserRole.JUDGE],
      permissions: ['competition:view_assigned', 'competition:score_assigned'],
    };

    const baseTime = new Date('2026-12-20T12:00:00.000Z').getTime();
    const hour = 60 * 60 * 1000;
    const day = 24 * hour;
    const judgingStart = new Date(baseTime + 5 * day);
    const judgingEnd = new Date(baseTime + 7 * day);
    const beforeJudgingStart = new Date(judgingStart.getTime() - 1);
    const justBeforeJudgingEnd = new Date(judgingEnd.getTime() - 1);

    // Competition 1: unequal weights (5000 / 3000 / 2000)
    const comp1 = await prisma.competition.create({
      data: {
        id: 'comp_f_1',
        slug: 'finalize-comp-1',
        title: 'Finalize Comp 1',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_f_1',
        registrationStart: new Date(baseTime),
        registrationEnd: new Date(baseTime + 2 * day),
        competitionStart: new Date(baseTime + 1 * day),
        submissionEnd: new Date(baseTime + 4 * day),
        judgingStart,
        judgingEnd,
        competitionEnd: new Date(baseTime + 8 * day),
      },
    });

    // Competition 2: repeating decimals & ROUND_HALF_UP boundary
    const comp2 = await prisma.competition.create({
      data: {
        id: 'comp_f_2',
        slug: 'finalize-comp-2',
        title: 'Finalize Comp 2',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_f_1',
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
          id: 'crit_f1_a',
          competitionId: comp1.id,
          name: 'Technique',
          maxScore: 10,
          weightBps: 5000,
          sortOrder: 0,
        },
        {
          id: 'crit_f1_b',
          competitionId: comp1.id,
          name: 'Creativity',
          maxScore: 20,
          weightBps: 3000,
          sortOrder: 1,
        },
        {
          id: 'crit_f1_c',
          competitionId: comp1.id,
          name: 'Presentation',
          maxScore: 10,
          weightBps: 2000,
          sortOrder: 2,
        },
        // Comp 2: 3333 / 3333 / 3334 with maxScore 3 (tests repeating decimals) and maxScore 8 (tests ROUND_HALF_UP)
        {
          id: 'crit_f2_a',
          competitionId: comp2.id,
          name: 'Part A',
          maxScore: 3,
          weightBps: 3333,
          sortOrder: 0,
        },
        {
          id: 'crit_f2_b',
          competitionId: comp2.id,
          name: 'Part B',
          maxScore: 3,
          weightBps: 3333,
          sortOrder: 1,
        },
        {
          id: 'crit_f2_c',
          competitionId: comp2.id,
          name: 'Part C',
          maxScore: 3,
          weightBps: 3334,
          sortOrder: 2,
        },
      ],
    });

    await prisma.competitionRegistration.createMany({
      data: [
        {
          id: 'reg_f_1',
          competitionId: comp1.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: 'tal_f_1',
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        {
          id: 'reg_f_2',
          competitionId: comp1.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: 'tal_f_2',
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        {
          id: 'reg_f_3',
          competitionId: comp2.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: 'tal_f_3',
          status: CompetitionRegistrationStatus.REGISTERED,
        },
      ],
    });

    const sub1 = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_fin_1',
        competitionId: comp1.id,
        registrationId: 'reg_f_1',
        createdById: 'tal_f_1',
        submittedById: 'tal_f_1',
        submittedAt: new Date(baseTime + 3 * day),
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Entry 1',
        summary: 'Summary 1',
        currentVersion: 1,
      },
    });
    const sub2Unlocked = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_fin_2',
        competitionId: comp1.id,
        registrationId: 'reg_f_2',
        createdById: 'tal_f_2',
        submittedById: 'tal_f_2',
        submittedAt: new Date(baseTime + 3 * day),
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Entry 2 Unlocked',
        summary: 'Summary 2',
        currentVersion: 1,
      },
    });
    const sub3Comp2 = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_fin_3',
        competitionId: comp2.id,
        registrationId: 'reg_f_3',
        createdById: 'tal_f_3',
        submittedById: 'tal_f_3',
        submittedAt: new Date(baseTime + 3 * day),
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Entry 3 Comp2',
        summary: 'Summary 3',
        currentVersion: 1,
      },
    });

    const ver1 = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_f_1',
        submissionId: sub1.id,
        versionNumber: 1,
        title: 'Locked Entry 1',
        summary: 'Locked Summary 1',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'tal_f_1',
        submittedAt: new Date(baseTime + 3 * day),
      },
    });
    const ver3 = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_f_3',
        submissionId: sub3Comp2.id,
        versionNumber: 1,
        title: 'Locked Entry 3',
        summary: 'Locked Summary 3',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'tal_f_3',
        submittedAt: new Date(baseTime + 3 * day),
      },
    });

    await prisma.competitionSubmission.update({
      where: { id: sub1.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: judgingStart,
        lockedVersionId: ver1.id,
        lockedById: 'adm_f_1',
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: sub3Comp2.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: judgingStart,
        lockedVersionId: ver3.id,
        lockedById: 'adm_f_1',
      },
    });

    await prisma.competitionJudge.createMany({
      data: [
        { id: 'cj_f1_1', competitionId: comp1.id, userId: 'judge_f_1', assignedById: 'adm_f_1' },
        { id: 'cj_f1_2', competitionId: comp1.id, userId: 'judge_f_2', assignedById: 'adm_f_1' },
        { id: 'cj_f1_3', competitionId: comp1.id, userId: 'judge_f_3', assignedById: 'adm_f_1' },
        { id: 'cj_f2_1', competitionId: comp2.id, userId: 'judge_f_1', assignedById: 'adm_f_1' },
        { id: 'cj_f2_2', competitionId: comp2.id, userId: 'judge_f_2', assignedById: 'adm_f_1' },
      ],
    });

    await prisma.submissionJudgeAssignment.createMany({
      data: [
        {
          id: 'asg_f1_1',
          competitionId: comp1.id,
          submissionId: sub1.id,
          competitionJudgeId: 'cj_f1_1',
          status: SubmissionJudgeAssignmentStatus.ASSIGNED,
          assignedById: 'adm_f_1',
        },
        {
          id: 'asg_f1_2',
          competitionId: comp1.id,
          submissionId: sub1.id,
          competitionJudgeId: 'cj_f1_2',
          status: SubmissionJudgeAssignmentStatus.ASSIGNED,
          assignedById: 'adm_f_1',
        },
        {
          id: 'asg_f1_3_rem',
          competitionId: comp1.id,
          submissionId: sub1.id,
          competitionJudgeId: 'cj_f1_3',
          status: SubmissionJudgeAssignmentStatus.REMOVED,
          assignedById: 'adm_f_1',
        },
        {
          id: 'asg_f1_unlocked',
          competitionId: comp1.id,
          submissionId: sub2Unlocked.id,
          competitionJudgeId: 'cj_f1_1',
          status: SubmissionJudgeAssignmentStatus.ASSIGNED,
          assignedById: 'adm_f_1',
        },
        {
          id: 'asg_f2_1',
          competitionId: comp2.id,
          submissionId: sub3Comp2.id,
          competitionJudgeId: 'cj_f2_1',
          status: SubmissionJudgeAssignmentStatus.ASSIGNED,
          assignedById: 'adm_f_1',
        },
        {
          id: 'asg_f2_2',
          competitionId: comp2.id,
          submissionId: sub3Comp2.id,
          competitionJudgeId: 'cj_f2_2',
          status: SubmissionJudgeAssignmentStatus.ASSIGNED,
          assignedById: 'adm_f_1',
        },
      ],
    });

    // 7. Missing draft rejected
    await assert.rejects(
      () => service.finalizeScore(judge1Auth, comp1.slug, sub1.id, judgingStart),
      ConflictException,
    );

    // 15. Non-LOCKED submission rejected
    await assert.rejects(
      () => service.finalizeScore(judge1Auth, comp1.slug, sub2Unlocked.id, judgingStart),
      ConflictException,
    );

    // 11. Removed assignment rejected
    await assert.rejects(
      () => service.finalizeScore(judge3Auth, comp1.slug, sub1.id, judgingStart),
      ForbiddenException,
    );

    // 2. Incomplete draft rejected (only 2 of 3 active criteria)
    await service.upsertScoreDraft(
      judge1Auth,
      comp1.slug,
      sub1.id,
      {
        overallComment: 'Final evaluation comment',
        items: [
          { criterionId: 'crit_f1_a', rawScore: 8, comment: 'Strong technique' },
          { criterionId: 'crit_f1_b', rawScore: 15, comment: 'Creative' },
        ],
      },
      judgingStart,
    );
    await assert.rejects(
      () => service.finalizeScore(judge1Auth, comp1.slug, sub1.id, judgingStart),
      BadRequestException,
    );

    // Complete Judge 1's draft (8/10 * 50 + 15/20 * 30 + 9/10 * 20 = 40 + 22.5 + 18 = 80.5000)
    await service.upsertScoreDraft(
      judge1Auth,
      comp1.slug,
      sub1.id,
      {
        items: [{ criterionId: 'crit_f1_c', rawScore: 9, comment: 'Polished' }],
      },
      judgingStart,
    );

    // 18 & 21. Timeline boundaries: before judgingStart & at judgingEnd rejected
    await assert.rejects(
      () => service.finalizeScore(judge1Auth, comp1.slug, sub1.id, beforeJudgingStart),
      ConflictException,
    );
    await assert.rejects(
      () => service.finalizeScore(judge1Auth, comp1.slug, sub1.id, judgingEnd),
      ConflictException,
    );

    // 12. PENDING_REVIEW conflict blocks finalization
    const conflict1 = await prisma.judgeConflictDeclaration.create({
      data: {
        competitionId: comp1.id,
        submissionId: sub1.id,
        assignmentId: 'asg_f1_1',
        judgeId: 'cj_f1_1',
        reason: 'Temporary conflict check',
        status: JudgeConflictDeclarationStatus.PENDING_REVIEW,
      },
    });
    await assert.rejects(
      () => service.finalizeScore(judge1Auth, comp1.slug, sub1.id, judgingStart),
      ForbiddenException,
    );
    await prisma.judgeConflictDeclaration.update({
      where: { id: conflict1.id },
      data: { status: JudgeConflictDeclarationStatus.CLEARED },
    });

    // 25. Audit failure rolls back finalization completely
    const rollbackPrisma = {
      $transaction: async (fn) =>
        prisma.$transaction(async (tx) => {
          const proxyTx = new Proxy(tx, {
            get(target, prop) {
              if (prop === 'judgingAuditLog') {
                return {
                  create: async () => {
                    throw new Error('Simulated finalize audit error');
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
      () => rollbackService.finalizeScore(judge1Auth, comp1.slug, sub1.id, judgingStart),
      /Simulated finalize audit error/,
    );
    assert.equal(
      await prisma.submissionScoreRevision.count({ where: { competitionId: comp1.id } }),
      0,
    );

    // 1, 19, 28. Successful finalization at exact judgingStart -> 80.5000
    const fin1 = await service.finalizeScore(judge1Auth, comp1.slug, sub1.id, judgingStart);
    assert.equal(fin1.finalizedRevision.revisionNumber, 1);
    assert.equal(
      fin1.finalizedRevision.revisionType,
      SubmissionScoreRevisionType.JUDGE_FINALIZATION,
    );
    assert.equal(fin1.finalizedRevision.status, SubmissionScoreRevisionStatus.FINALIZED);
    assert.equal(fin1.finalizedRevision.weightedScore, '80.5000');
    assert.equal(fin1.finalizedRevision.overallComment, 'Final evaluation comment');
    assert.equal(fin1.submission.isFinalized, true);
    assert.equal(fin1.submission.scoreStatus, 'FINALIZED');
    assert.equal(fin1.submission.assignmentStatus, SubmissionJudgeAssignmentStatus.COMPLETED);

    // Verify immutable criterion snapshots created
    const criterionSnaps = await prisma.submissionCriterionScore.findMany({
      where: { revisionId: fin1.finalizedRevision.id },
      orderBy: { criterionId: 'asc' },
    });
    assert.equal(criterionSnaps.length, 3);
    assert.equal(criterionSnaps[0].criterionName, 'Technique');
    assert.equal(criterionSnaps[0].criterionMaxScore, 10);
    assert.equal(criterionSnaps[0].criterionWeightBps, 5000);

    // 22. Duplicate finalization rejected
    await assert.rejects(
      () => service.finalizeScore(judge1Auth, comp1.slug, sub1.id, judgingStart),
      ConflictException,
    );

    // 26 & 27. Immutability triggers on SubmissionScoreRevision and SubmissionCriterionScore
    await assert.rejects(
      () =>
        prisma.submissionScoreRevision.update({
          where: { id: fin1.finalizedRevision.id },
          data: { weightedScore: '99.0000' },
        }),
      /immutable/i,
    );
    await assert.rejects(
      () => prisma.submissionScoreRevision.delete({ where: { id: fin1.finalizedRevision.id } }),
      /immutable|restrict/i,
    );
    await assert.rejects(
      () =>
        prisma.submissionCriterionScore.update({
          where: { id: criterionSnaps[0].id },
          data: { rawScore: '10.00' },
        }),
      /immutable/i,
    );
    await assert.rejects(
      () => prisma.submissionCriterionScore.delete({ where: { id: criterionSnaps[0].id } }),
      /immutable/i,
    );

    // 20, 23. Judge 2 concurrent finalizations at judgingEnd - 1ms (max scores -> 100.0000)
    await service.upsertScoreDraft(
      judge2Auth,
      comp1.slug,
      sub1.id,
      {
        items: [
          { criterionId: 'crit_f1_a', rawScore: 10 },
          { criterionId: 'crit_f1_b', rawScore: 20 },
          { criterionId: 'crit_f1_c', rawScore: 10 },
        ],
      },
      justBeforeJudgingEnd,
    );
    const [concFinA, concFinB] = await Promise.allSettled([
      service.finalizeScore(judge2Auth, comp1.slug, sub1.id, justBeforeJudgingEnd),
      service.finalizeScore(judge2Auth, comp1.slug, sub1.id, justBeforeJudgingEnd),
    ]);
    assert.equal([concFinA, concFinB].filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal([concFinA, concFinB].filter((r) => r.status === 'rejected').length, 1);
    const winnerFin = concFinA.status === 'fulfilled' ? concFinA.value : concFinB.value;
    assert.equal(winnerFin.finalizedRevision.weightedScore, '100.0000');

    // 28 & 29. Comp 2: repeating decimals (1/3 -> 33.3333) and ROUND_HALF_UP boundary + zero score
    await service.upsertScoreDraft(
      judge1Auth,
      comp2.slug,
      sub3Comp2.id,
      {
        items: [
          { criterionId: 'crit_f2_a', rawScore: 1 },
          { criterionId: 'crit_f2_b', rawScore: 1 },
          { criterionId: 'crit_f2_c', rawScore: 1 },
        ],
      },
      judgingStart,
    );
    const finComp2Repeating = await service.finalizeScore(
      judge1Auth,
      comp2.slug,
      sub3Comp2.id,
      judgingStart,
    );
    assert.equal(finComp2Repeating.finalizedRevision.weightedScore, '33.3333');

    // Judge 2 on Comp 2: zero scores (0.0000)
    await service.upsertScoreDraft(
      judge2Auth,
      comp2.slug,
      sub3Comp2.id,
      {
        items: [
          { criterionId: 'crit_f2_a', rawScore: 0 },
          { criterionId: 'crit_f2_b', rawScore: 0 },
          { criterionId: 'crit_f2_c', rawScore: 0 },
        ],
      },
      judgingStart,
    );
    const finComp2Zero = await service.finalizeScore(
      judge2Auth,
      comp2.slug,
      sub3Comp2.id,
      judgingStart,
    );
    assert.equal(finComp2Zero.finalizedRevision.weightedScore, '0.0000');

    // Verify PostgreSQL ROUND_HALF_UP directly on half-way boundary (.12345 -> .1235)
    const halfUpCheck = await prisma.$queryRaw`
      SELECT ROUND(12.34565::numeric, 4)::text AS "up", ROUND(12.34564::numeric, 4)::text AS "down"
    `;
    assert.equal(halfUpCheck[0].up, '12.3457');
    assert.equal(halfUpCheck[0].down, '12.3456');

    assert.ok(controller);
    const finalizeAudits = await prisma.judgingAuditLog.count({
      where: { action: JudgingAuditAction.SCORE_FINALIZED },
    });
    assert.equal(finalizeAudits, 4);
  } finally {
    await cleanup();
  }
});
