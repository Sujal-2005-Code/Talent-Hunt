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
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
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
import { CompetitionsAdminController } from '../dist/competitions/competitions-admin.controller.js';
import { CompetitionsJudgingService } from '../dist/competitions/competitions-judging.service.js';
import { CorrectSubmissionScoreDto } from '../dist/competitions/dto/correct-submission-score.dto.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';
import { ValidationPipe } from '@nestjs/common';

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

  const dbName = `talent_hunt_test_617f4c3_${crypto.randomBytes(4).toString('hex')}`;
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

function makeAuthUser(id, role, permissions) {
  return {
    id,
    email: `${id}@example.test`,
    fullName: id,
    role,
    roles: [role],
    permissions,
    status: AccountStatus.ACTIVE,
    emailVerified: true,
    sessionId: `sess_${id}`,
  };
}

function createExecutionContext(req) {
  return {
    getHandler: () => CompetitionsAdminController.prototype.correctSubmissionScore,
    getClass: () => CompetitionsAdminController,
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => ({}),
    }),
  };
}

const dtoPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function transformCorrectionDto(payload) {
  return dtoPipe.transform(payload, { type: 'body', metatype: CorrectSubmissionScoreDto });
}

test('Admin score correction endpoint enforces session auth, RBAC, and OriginCsrfGuard', async () => {
  const reflector = new Reflector();
  const rbacGuard = new RbacGuard(reflector, new RbacService({}));
  const csrfGuard = new OriginCsrfGuard({ get: () => 'http://localhost:3000' });
  const sessionGuard = new SessionAuthGuard({
    getCookieConfig: () => ({ cookieName: 'th_session' }),
    validateSessionToken: async () => null,
  });

  // Unauthenticated request blocked by SessionAuthGuard
  await assert.rejects(
    () =>
      sessionGuard.canActivate(
        createExecutionContext({ headers: {}, cookies: {}, method: 'POST' }),
      ),
    UnauthorizedException,
  );

  // Non-admin or missing competition:manage blocked by RbacGuard
  assert.throws(
    () =>
      rbacGuard.canActivate(
        createExecutionContext({
          authUser: makeAuthUser('judge_1', UserRole.JUDGE, ['competition:view_assigned']),
        }),
      ),
    ForbiddenException,
  );
  assert.throws(
    () =>
      rbacGuard.canActivate(
        createExecutionContext({
          authUser: makeAuthUser('admin_no_perm', UserRole.ADMIN, ['admin:access']),
        }),
      ),
    ForbiddenException,
  );

  // Authorized ADMIN passes RBAC
  assert.equal(
    rbacGuard.canActivate(
      createExecutionContext({
        authUser: makeAuthUser('admin_ok', UserRole.ADMIN, ['admin:access', 'competition:manage']),
      }),
    ),
    true,
  );

  // CSRF check rejects cross-origin POST
  assert.throws(
    () =>
      csrfGuard.canActivate(
        createExecutionContext({
          method: 'POST',
          headers: { origin: 'https://evil.example.com', host: 'localhost:4000' },
        }),
      ),
    ForbiddenException,
  );
});

test('Admin score correction enforces locking, COI, lifecycle, historical snapshots, concurrency, and rollback (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();
  try {
    const eligibilityService = new CompetitionEligibilityService(prisma);
    const judgingService = new CompetitionsJudgingService(prisma, eligibilityService);

    await prisma.user.createMany({
      data: [
        {
          id: 'adm_owner',
          fullName: 'Admin Owner',
          email: 'adm-owner@example.test',
          passwordHash: 'hash',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'adm_other',
          fullName: 'Admin Other',
          email: 'adm-other@example.test',
          passwordHash: 'hash',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'super_adm',
          fullName: 'Super Admin',
          email: 'super-adm@example.test',
          passwordHash: 'hash',
          role: UserRole.SUPER_ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_lead',
          fullName: 'Team Leader',
          email: 'tal-lead@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_1',
          fullName: 'Judge One',
          email: 'judge-1@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_2',
          fullName: 'Judge Two',
          email: 'judge-2@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
      ],
    });

    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const comp = await prisma.competition.create({
      data: {
        id: 'comp_corr',
        slug: 'corr-api-comp',
        title: 'Correction API Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.TEAM,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_owner',
        registrationStart: new Date(now - 6 * day),
        registrationEnd: new Date(now - 4 * day),
        competitionStart: new Date(now - 5 * day),
        submissionEnd: new Date(now - 3 * day),
        judgingStart: new Date(now - 1 * day),
        judgingEnd: new Date(now + 2 * day),
        competitionEnd: new Date(now + 3 * day),
      },
    });

    const team = await prisma.competitionTeam.create({
      data: {
        id: 'team_corr',
        competitionId: comp.id,
        name: 'Team Alpha',
        normalizedName: 'team alpha',
        leaderId: 'tal_lead',
        status: CompetitionTeamStatus.REGISTERED,
      },
    });
    await prisma.competitionTeamMember.createMany({
      data: [
        {
          competitionId: comp.id,
          teamId: team.id,
          userId: 'tal_lead',
          role: 'LEADER',
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        {
          competitionId: comp.id,
          teamId: team.id,
          userId: 'super_adm',
          role: 'MEMBER',
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
      ],
    });
    const reg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_corr',
        competitionId: comp.id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: team.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });

    const sub = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_corr',
        competitionId: comp.id,
        registrationId: reg.id,
        createdById: 'tal_lead',
        submittedById: 'tal_lead',
        title: 'Team Entry',
        summary: 'Summary',
        status: CompetitionSubmissionStatus.SUBMITTED,
        currentVersion: 1,
        submittedAt: new Date(now - 3 * day),
      },
    });
    const ver = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_corr',
        submissionId: sub.id,
        versionNumber: 1,
        title: 'Team Entry',
        summary: 'Summary',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'tal_lead',
        submittedAt: new Date(now - 3 * day),
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: sub.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: new Date(now - 1 * day),
        lockedVersionId: ver.id,
      },
    });

    const crit1 = await prisma.evaluationCriterion.create({
      data: {
        id: 'crit_corr_1',
        competitionId: comp.id,
        name: 'Technique',
        maxScore: 3,
        weightBps: 5000,
        sortOrder: 0,
      },
    });
    const crit2 = await prisma.evaluationCriterion.create({
      data: {
        id: 'crit_corr_2',
        competitionId: comp.id,
        name: 'Originality',
        maxScore: 20,
        weightBps: 5000,
        sortOrder: 1,
      },
    });

    const cj1 = await prisma.competitionJudge.create({
      data: {
        id: 'cj_corr_1',
        competitionId: comp.id,
        userId: 'judge_1',
        status: CompetitionJudgeStatus.ACTIVE,
        assignedById: 'adm_owner',
      },
    });
    const cj2 = await prisma.competitionJudge.create({
      data: {
        id: 'cj_corr_2',
        competitionId: comp.id,
        userId: 'judge_2',
        status: CompetitionJudgeStatus.ACTIVE,
        assignedById: 'adm_owner',
      },
    });

    const assign1 = await prisma.submissionJudgeAssignment.create({
      data: {
        id: 'assign_corr_1',
        competitionId: comp.id,
        submissionId: sub.id,
        competitionJudgeId: cj1.id,
        status: SubmissionJudgeAssignmentStatus.COMPLETED,
        assignedById: 'adm_owner',
      },
    });
    const assign2 = await prisma.submissionJudgeAssignment.create({
      data: {
        id: 'assign_corr_2',
        competitionId: comp.id,
        submissionId: sub.id,
        competitionJudgeId: cj2.id,
        status: SubmissionJudgeAssignmentStatus.IN_PROGRESS,
        assignedById: 'adm_owner',
      },
    });

    const score1 = await prisma.submissionScore.create({
      data: {
        id: 'score_corr_1',
        assignmentId: assign1.id,
        competitionId: comp.id,
        submissionId: sub.id,
        judgeId: cj1.id,
        lockedVersionId: ver.id,
      },
    });
    const score2 = await prisma.submissionScore.create({
      data: {
        id: 'score_corr_2',
        assignmentId: assign2.id,
        competitionId: comp.id,
        submissionId: sub.id,
        judgeId: cj2.id,
        lockedVersionId: ver.id,
      },
    });

    const rev1 = await prisma.submissionScoreRevision.create({
      data: {
        id: 'rev_corr_1',
        submissionScoreId: score1.id,
        competitionId: comp.id,
        revisionNumber: 1,
        revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
        status: SubmissionScoreRevisionStatus.FINALIZED,
        weightedScore: '55.0000',
        overallComment: 'Initial judge note',
        createdById: 'judge_1',
      },
    });
    await prisma.submissionCriterionScore.createMany({
      data: [
        {
          id: 'scs_corr_1',
          revisionId: rev1.id,
          competitionId: comp.id,
          criterionId: crit1.id,
          criterionName: 'Technique',
          criterionMaxScore: 3,
          criterionWeightBps: 5000,
          rawScore: '1.50',
          comment: 'Keep this comment',
        },
        {
          id: 'scs_corr_2',
          revisionId: rev1.id,
          competitionId: comp.id,
          criterionId: crit2.id,
          criterionName: 'Originality',
          criterionMaxScore: 20,
          criterionWeightBps: 5000,
          rawScore: '12.00',
          comment: 'Initial originality note',
        },
      ],
    });
    const revOther = await prisma.submissionScoreRevision.create({
      data: {
        id: 'rev_corr_2',
        submissionScoreId: score2.id,
        competitionId: comp.id,
        revisionNumber: 1,
        revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
        status: SubmissionScoreRevisionStatus.FINALIZED,
        weightedScore: '70.0000',
        createdById: 'judge_2',
      },
    });
    await prisma.submissionCriterionScore.createMany({
      data: [
        {
          revisionId: revOther.id,
          competitionId: comp.id,
          criterionId: crit1.id,
          criterionName: 'Technique',
          criterionMaxScore: 3,
          criterionWeightBps: 5000,
          rawScore: '2.00',
        },
        {
          revisionId: revOther.id,
          competitionId: comp.id,
          criterionId: crit2.id,
          criterionName: 'Originality',
          criterionMaxScore: 20,
          criterionWeightBps: 5000,
          rawScore: '15.00',
        },
      ],
    });

    const ownerAdmin = makeAuthUser('adm_owner', UserRole.ADMIN, [
      'admin:access',
      'competition:manage',
    ]);
    const otherAdmin = makeAuthUser('adm_other', UserRole.ADMIN, [
      'admin:access',
      'competition:manage',
    ]);
    const superWithoutManageAll = makeAuthUser('super_adm', UserRole.SUPER_ADMIN, [
      'admin:access',
      'competition:manage',
    ]);
    const superWithManageAll = makeAuthUser('super_adm', UserRole.SUPER_ADMIN, [
      'admin:access',
      'competition:manage',
      'competition:manage_all',
    ]);

    // Non-creator ADMIN and SUPER_ADMIN without competition:manage_all are rejected
    await assert.rejects(
      async () =>
        judgingService.correctSubmissionScore(
          otherAdmin,
          comp.id,
          sub.id,
          score1.id,
          await transformCorrectionDto({
            expectedRevisionNumber: 1,
            reason: 'Unauthorized check',
            overallComment: 'Changed',
          }),
        ),
      ForbiddenException,
    );
    await assert.rejects(
      async () =>
        judgingService.correctSubmissionScore(
          superWithoutManageAll,
          comp.id,
          sub.id,
          score1.id,
          await transformCorrectionDto({
            expectedRevisionNumber: 1,
            reason: 'No manage_all check',
            overallComment: 'Changed',
          }),
        ),
      ForbiddenException,
    );

    // Personal COI / self-judging rejected even for SUPER_ADMIN with competition:manage_all
    await assert.rejects(
      async () =>
        judgingService.correctSubmissionScore(
          superWithManageAll,
          comp.id,
          sub.id,
          score1.id,
          await transformCorrectionDto({
            expectedRevisionNumber: 1,
            reason: 'COI check',
            overallComment: 'Changed',
          }),
        ),
      ConflictException,
    );

    // Ineligible assignment status (IN_PROGRESS) rejected
    await assert.rejects(
      async () =>
        judgingService.correctSubmissionScore(
          ownerAdmin,
          comp.id,
          sub.id,
          score2.id,
          await transformCorrectionDto({
            expectedRevisionNumber: 1,
            reason: 'Ineligible status',
            overallComment: 'Changed',
          }),
        ),
      ConflictException,
    );

    // Before judgingStart rejected
    await assert.rejects(
      async () =>
        judgingService.correctSubmissionScore(
          ownerAdmin,
          comp.id,
          sub.id,
          score1.id,
          await transformCorrectionDto({
            expectedRevisionNumber: 1,
            reason: 'Too early',
            overallComment: 'Changed',
          }),
          new Date(comp.judgingStart.getTime() - 1000),
        ),
      ConflictException,
    );

    // No-op rejected (unchanged values & omitted comments)
    await assert.rejects(
      async () =>
        judgingService.correctSubmissionScore(
          ownerAdmin,
          comp.id,
          sub.id,
          score1.id,
          await transformCorrectionDto({
            expectedRevisionNumber: 1,
            reason: 'No-op attempt',
            items: [{ criterionId: crit1.id, rawScore: '1.50' }],
          }),
        ),
      BadRequestException,
    );

    // Invalid criterion ID and out-of-range rawScore rejected
    await assert.rejects(
      async () =>
        judgingService.correctSubmissionScore(
          ownerAdmin,
          comp.id,
          sub.id,
          score1.id,
          await transformCorrectionDto({
            expectedRevisionNumber: 1,
            reason: 'Unknown criterion',
            items: [{ criterionId: 'crit_unknown_1', rawScore: '1.00' }],
          }),
        ),
      BadRequestException,
    );
    await assert.rejects(
      async () =>
        judgingService.correctSubmissionScore(
          ownerAdmin,
          comp.id,
          sub.id,
          score1.id,
          await transformCorrectionDto({
            expectedRevisionNumber: 1,
            reason: 'Exceeds max',
            items: [{ criterionId: crit1.id, rawScore: '3.01' }],
          }),
        ),
      BadRequestException,
    );

    // 1. Partial correction: update crit1 rawScore to 1.00 (1/3 * 50 + 12/20 * 50 = 16.666666... + 30 = 46.6667 HALF_UP),
    // omit crit1 comment (preserved), omit crit2 (preserved), omit overallComment (preserved)
    const res1 = await judgingService.correctSubmissionScore(
      ownerAdmin,
      comp.id,
      sub.id,
      score1.id,
      await transformCorrectionDto({
        expectedRevisionNumber: 1,
        reason: '  Recalibrate technique score  ',
        items: [{ criterionId: crit1.id, rawScore: '1.00' }],
      }),
    );
    assert.equal(res1.previousRevision.revisionNumber, 1);
    assert.equal(res1.previousRevision.status, SubmissionScoreRevisionStatus.SUPERSEDED);
    assert.equal(res1.currentRevision.revisionNumber, 2);
    assert.equal(res1.currentRevision.revisionType, SubmissionScoreRevisionType.ADMIN_CORRECTION);
    assert.equal(res1.currentRevision.status, SubmissionScoreRevisionStatus.FINALIZED);
    assert.equal(res1.currentRevision.previousRevisionId, rev1.id);
    assert.equal(res1.currentRevision.weightedScore, '46.6667');
    assert.equal(res1.currentRevision.overallComment, 'Initial judge note');
    assert.equal(res1.currentRevision.correctionReason, 'Recalibrate technique score');
    assert.equal(res1.criterionScores.length, 2);
    assert.equal(res1.criterionScores[0].rawScore, '1.00');
    assert.equal(res1.criterionScores[0].comment, 'Keep this comment');
    assert.equal(res1.criterionScores[1].rawScore, '12.00');
    assert.equal(res1.criterionScores[1].comment, 'Initial originality note');

    // Stale expectedRevisionNumber (1) rejected with 409 ConflictException
    await assert.rejects(
      async () =>
        judgingService.correctSubmissionScore(
          ownerAdmin,
          comp.id,
          sub.id,
          score1.id,
          await transformCorrectionDto({
            expectedRevisionNumber: 1,
            reason: 'Stale revision',
            overallComment: 'Should fail',
          }),
        ),
      ConflictException,
    );

    // 2. Concurrent corrections with expectedRevisionNumber = 2: exactly 1 succeeds, 1 fails with ConflictException
    const [c1, c2] = await Promise.allSettled([
      judgingService.correctSubmissionScore(
        ownerAdmin,
        comp.id,
        sub.id,
        score1.id,
        await transformCorrectionDto({
          expectedRevisionNumber: 2,
          reason: 'Concurrent update A',
          overallComment: 'Updated overall A',
        }),
      ),
      judgingService.correctSubmissionScore(
        ownerAdmin,
        comp.id,
        sub.id,
        score1.id,
        await transformCorrectionDto({
          expectedRevisionNumber: 2,
          reason: 'Concurrent update B',
          overallComment: 'Updated overall B',
        }),
      ),
    ]);
    const fulfilled = [c1, c2].filter((r) => r.status === 'fulfilled');
    const rejected = [c1, c2].filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.ok(rejected[0].reason instanceof ConflictException);
    assert.equal(fulfilled[0].value.currentRevision.revisionNumber, 3);

    // 3. Emergency rubric override + post-judgingEnd PUBLISHED correction + explicit null comment clearing
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('talent_hunt.allow_rubric_override', 'true', true)`;
      await tx.evaluationCriterion.update({
        where: { id: crit1.id },
        data: { name: 'Technique Overridden', maxScore: 100, weightBps: 9000 },
      });
    });

    const res4 = await judgingService.correctSubmissionScore(
      ownerAdmin,
      comp.id,
      sub.id,
      score1.id,
      await transformCorrectionDto({
        expectedRevisionNumber: 3,
        reason: 'Post-judgingEnd correction preserving snapshot A',
        overallComment: '   ',
        items: [{ criterionId: crit1.id, rawScore: '2.00', comment: null }],
      }),
      new Date(comp.judgingEnd.getTime() + 60_000),
    );
    assert.equal(res4.currentRevision.revisionNumber, 4);
    assert.equal(res4.currentRevision.overallComment, null);
    assert.equal(res4.criterionScores[0].criterionName, 'Technique');
    assert.equal(res4.criterionScores[0].criterionMaxScore, 3);
    assert.equal(res4.criterionScores[0].criterionWeightBps, 5000);
    assert.equal(res4.criterionScores[0].comment, null);

    // Judge privacy: judge_2 cannot see judge_1's corrected score via judge endpoint
    const judge2Detail = await judgingService.getAssignedSubmission(
      makeAuthUser('judge_2', UserRole.JUDGE, ['competition:view_assigned']),
      comp.slug,
      sub.id,
    );
    assert.equal(judge2Detail.submission.score.weightedScore, '70.0000');
    assert.equal(JSON.stringify(judge2Detail).includes(res4.currentRevision.id), false);
    assert.equal(
      JSON.stringify(judge2Detail).includes('Post-judgingEnd correction preserving snapshot A'),
      false,
    );

    // Audit log recorded for all 3 committed corrections
    const auditLogs = await prisma.judgingAuditLog.findMany({
      where: {
        submissionScoreId: score1.id,
        action: JudgingAuditAction.SCORE_CORRECTED,
      },
      orderBy: { createdAt: 'asc' },
    });
    assert.equal(auditLogs.length, 3);

    // Blocked competition statuses (COMPLETED, CANCELLED, ARCHIVED) rejected
    for (const blockedStatus of [
      CompetitionStatus.COMPLETED,
      CompetitionStatus.CANCELLED,
      CompetitionStatus.ARCHIVED,
    ]) {
      await prisma.competition.update({
        where: { id: comp.id },
        data: { status: blockedStatus },
      });
      await assert.rejects(
        async () =>
          judgingService.correctSubmissionScore(
            ownerAdmin,
            comp.id,
            sub.id,
            score1.id,
            await transformCorrectionDto({
              expectedRevisionNumber: 4,
              reason: `Blocked in ${blockedStatus}`,
              overallComment: 'Should fail',
            }),
          ),
        ConflictException,
      );
    }

    // Atomic rollback verification: restore PUBLISHED and simulate audit failure
    await prisma.competition.update({
      where: { id: comp.id },
      data: { status: CompetitionStatus.PUBLISHED },
    });
    const failingJudgingService = new CompetitionsJudgingService(
      {
        $transaction: async (fn) =>
          prisma.$transaction(async (tx) => {
            const proxyTx = new Proxy(tx, {
              get(target, prop) {
                if (prop === 'judgingAuditLog') {
                  return {
                    create: async () => {
                      throw new Error('Simulated audit failure');
                    },
                  };
                }
                return target[prop];
              },
            });
            return fn(proxyTx);
          }),
      },
      eligibilityService,
    );
    await assert.rejects(
      async () =>
        failingJudgingService.correctSubmissionScore(
          ownerAdmin,
          comp.id,
          sub.id,
          score1.id,
          await transformCorrectionDto({
            expectedRevisionNumber: 4,
            reason: 'Rollback test',
            overallComment: 'Should roll back',
          }),
        ),
      /Simulated audit failure/,
    );
    const rev4AfterRollback = await prisma.submissionScoreRevision.findUniqueOrThrow({
      where: { id: res4.currentRevision.id },
    });
    assert.equal(rev4AfterRollback.status, SubmissionScoreRevisionStatus.FINALIZED);
    const revCountAfterRollback = await prisma.submissionScoreRevision.count({
      where: { submissionScoreId: score1.id },
    });
    assert.equal(revCountAfterRollback, 4);
  } finally {
    await cleanup();
  }
});
