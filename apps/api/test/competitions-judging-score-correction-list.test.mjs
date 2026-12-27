import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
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
  SubmissionScoreRevisionStatus,
  SubmissionScoreRevisionType,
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

  const dbName = `talent_hunt_test_score_list_${crypto.randomBytes(4).toString('hex')}`;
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

function makeAuthUser(id, role = UserRole.ADMIN, extraPermissions = []) {
  return {
    id,
    fullName: `User ${id}`,
    email: `${id}@example.test`,
    role,
    roles: [role],
    permissions: ['admin:access', 'competition:manage', ...extraPermissions],
    status: AccountStatus.ACTIVE,
    emailVerified: true,
    onboardingComplete: true,
    onboardingState: OnboardingProgressState.COMPLETED,
    sessionId: `sess_${id}`,
  };
}

async function seedFixture(prisma) {
  const adminOwnerId = 'admin_owner_scores_1';
  const otherAdminId = 'admin_other_scores_1';
  const superAdminId = 'super_admin_scores_1';
  const talentId = 'talent_scores_1';
  const judge1Id = 'judge_scores_user_1';
  const judge2Id = 'judge_scores_user_2';
  const judge3Id = 'judge_scores_user_3';

  for (const [id, role, fullName, email] of [
    [adminOwnerId, UserRole.ADMIN, 'Owner Admin', 'owner-scores@example.test'],
    [otherAdminId, UserRole.ADMIN, 'Other Admin', 'other-scores@example.test'],
    [superAdminId, UserRole.SUPER_ADMIN, 'Super Admin', 'super-scores@example.test'],
    [talentId, UserRole.TALENT, 'Competitor Talent', 'talent-scores@example.test'],
    [judge1Id, UserRole.JUDGE, 'Secret Judge One', 'judge1-secret@example.test'],
    [judge2Id, UserRole.JUDGE, 'Secret Judge Two', 'judge2-secret@example.test'],
    [judge3Id, UserRole.JUDGE, 'Secret Judge Three', 'judge3-secret@example.test'],
  ]) {
    await prisma.user.create({
      data: {
        id,
        fullName,
        email,
        passwordHash: 'hash',
        role,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });
  }

  const now = Date.now();
  const competition = await prisma.competition.create({
    data: {
      id: 'comp_scores_1',
      slug: 'comp-scores-1',
      title: 'Score List Competition',
      description: 'Desc',
      rules: 'Rules',
      participationMode: CompetitionParticipationMode.INDIVIDUAL,
      minTeamSize: 1,
      maxTeamSize: 1,
      registrationStart: new Date(now - 10 * 86_400_000),
      registrationEnd: new Date(now - 5 * 86_400_000),
      competitionStart: new Date(now - 8 * 86_400_000),
      submissionEnd: new Date(now - 2 * 86_400_000),
      competitionEnd: new Date(now + 10 * 86_400_000),
      judgingStart: new Date(now - 86_400_000),
      judgingEnd: new Date(now + 5 * 86_400_000),
      status: CompetitionStatus.PUBLISHED,
      createdById: adminOwnerId,
    },
  });

  const otherCompetition = await prisma.competition.create({
    data: {
      id: 'comp_scores_2',
      slug: 'comp-scores-2',
      title: 'Other Competition',
      description: 'Desc',
      rules: 'Rules',
      participationMode: CompetitionParticipationMode.INDIVIDUAL,
      minTeamSize: 1,
      maxTeamSize: 1,
      registrationStart: new Date(now - 10 * 86_400_000),
      registrationEnd: new Date(now - 5 * 86_400_000),
      competitionStart: new Date(now - 8 * 86_400_000),
      submissionEnd: new Date(now - 2 * 86_400_000),
      competitionEnd: new Date(now + 10 * 86_400_000),
      judgingStart: new Date(now - 86_400_000),
      judgingEnd: new Date(now + 5 * 86_400_000),
      status: CompetitionStatus.PUBLISHED,
      createdById: otherAdminId,
    },
  });

  const crit1 = await prisma.evaluationCriterion.create({
    data: {
      id: 'crit_scores_1',
      competitionId: competition.id,
      name: 'Craft',
      maxScore: 10,
      weightBps: 10000,
      sortOrder: 1,
      isRequired: true,
      isActive: true,
    },
  });

  const reg = await prisma.competitionRegistration.create({
    data: {
      id: 'reg_scores_1',
      competitionId: competition.id,
      registrationType: CompetitionRegistrationType.INDIVIDUAL,
      userId: talentId,
      status: CompetitionRegistrationStatus.REGISTERED,
    },
  });

  const submission = await prisma.competitionSubmission.create({
    data: {
      id: 'sub_scores_1',
      competitionId: competition.id,
      registrationId: reg.id,
      createdById: talentId,
      submittedById: talentId,
      title: 'Locked Entry',
      summary: 'Summary',
      status: CompetitionSubmissionStatus.SUBMITTED,
      currentVersion: 1,
      submittedAt: new Date(now - 3 * 86_400_000),
    },
  });

  const lockedVersion = await prisma.competitionSubmissionVersion.create({
    data: {
      id: 'ver_scores_1',
      submissionId: submission.id,
      versionNumber: 1,
      title: 'Locked Entry',
      summary: 'Summary',
      submittedByUserId: talentId,
      submittedAt: new Date(now - 3 * 86_400_000),
      mediaSnapshotJson: [],
    },
  });

  await prisma.competitionSubmission.update({
    where: { id: submission.id },
    data: {
      status: CompetitionSubmissionStatus.LOCKED,
      lockedVersionId: lockedVersion.id,
      lockedAt: new Date(now - 86_400_000),
    },
  });

  const otherReg = await prisma.competitionRegistration.create({
    data: {
      id: 'reg_scores_2',
      competitionId: otherCompetition.id,
      registrationType: CompetitionRegistrationType.INDIVIDUAL,
      userId: talentId,
      status: CompetitionRegistrationStatus.REGISTERED,
    },
  });

  const otherSubmission = await prisma.competitionSubmission.create({
    data: {
      id: 'sub_scores_2',
      competitionId: otherCompetition.id,
      registrationId: otherReg.id,
      createdById: talentId,
      submittedById: talentId,
      title: 'Other Entry',
      summary: 'Summary',
      status: CompetitionSubmissionStatus.DRAFT,
      currentVersion: 1,
    },
  });

  const cj1 = await prisma.competitionJudge.create({
    data: {
      id: 'cj_scores_1',
      competitionId: competition.id,
      userId: judge1Id,
      status: CompetitionJudgeStatus.ACTIVE,
      assignedById: adminOwnerId,
    },
  });
  const cj2 = await prisma.competitionJudge.create({
    data: {
      id: 'cj_scores_2',
      competitionId: competition.id,
      userId: judge2Id,
      status: CompetitionJudgeStatus.ACTIVE,
      assignedById: adminOwnerId,
    },
  });
  const cj3 = await prisma.competitionJudge.create({
    data: {
      id: 'cj_scores_3',
      competitionId: competition.id,
      userId: judge3Id,
      status: CompetitionJudgeStatus.ACTIVE,
      assignedById: adminOwnerId,
    },
  });

  const asgn1 = await prisma.submissionJudgeAssignment.create({
    data: {
      id: 'asgn_scores_1',
      competitionId: competition.id,
      submissionId: submission.id,
      competitionJudgeId: cj1.id,
      status: SubmissionJudgeAssignmentStatus.COMPLETED,
      assignedById: adminOwnerId,
      createdAt: new Date(now - 50_000),
    },
  });
  const asgn2 = await prisma.submissionJudgeAssignment.create({
    data: {
      id: 'asgn_scores_2',
      competitionId: competition.id,
      submissionId: submission.id,
      competitionJudgeId: cj2.id,
      status: SubmissionJudgeAssignmentStatus.IN_PROGRESS,
      assignedById: adminOwnerId,
      createdAt: new Date(now - 40_000),
    },
  });
  const asgn3 = await prisma.submissionJudgeAssignment.create({
    data: {
      id: 'asgn_scores_3',
      competitionId: competition.id,
      submissionId: submission.id,
      competitionJudgeId: cj3.id,
      status: SubmissionJudgeAssignmentStatus.COMPLETED,
      assignedById: adminOwnerId,
      createdAt: new Date(now - 30_000),
    },
  });

  const score1 = await prisma.submissionScore.create({
    data: {
      id: 'score_sub_1',
      competitionId: competition.id,
      submissionId: submission.id,
      lockedVersionId: lockedVersion.id,
      assignmentId: asgn1.id,
      judgeId: cj1.id,
    },
  });

  await prisma.submissionScoreRevision.create({
    data: {
      id: 'rev_sub_1_1',
      submissionScoreId: score1.id,
      competitionId: competition.id,
      revisionNumber: 1,
      revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
      status: SubmissionScoreRevisionStatus.FINALIZED,
      weightedScore: '80.0000',
      overallComment: 'Solid work',
      createdById: judge1Id,
      criterionScores: {
        create: [
          {
            id: 'cs_sub_1_1',
            criterionId: crit1.id,
            criterionName: crit1.name,
            criterionMaxScore: crit1.maxScore,
            criterionWeightBps: crit1.weightBps,
            rawScore: '8.00',
            comment: 'Nice craft',
          },
        ],
      },
    },
  });

  // Draft-only IN_PROGRESS score (must be excluded)
  const score2 = await prisma.submissionScore.create({
    data: {
      id: 'score_sub_2',
      competitionId: competition.id,
      submissionId: submission.id,
      lockedVersionId: lockedVersion.id,
      assignmentId: asgn2.id,
      judgeId: cj2.id,
      draftOverallComment: 'Unfinished draft',
    },
  });
  await prisma.submissionScoreDraftItem.create({
    data: {
      id: 'draft_sub_2',
      submissionScoreId: score2.id,
      competitionId: competition.id,
      criterionId: crit1.id,
      rawScore: '5.00',
      comment: 'Draft note',
    },
  });

  // Second COMPLETED finalized score
  const score3 = await prisma.submissionScore.create({
    data: {
      id: 'score_sub_3',
      competitionId: competition.id,
      submissionId: submission.id,
      lockedVersionId: lockedVersion.id,
      assignmentId: asgn3.id,
      judgeId: cj3.id,
    },
  });
  await prisma.submissionScoreRevision.create({
    data: {
      id: 'rev_sub_3_1',
      submissionScoreId: score3.id,
      competitionId: competition.id,
      revisionNumber: 1,
      revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
      status: SubmissionScoreRevisionStatus.FINALIZED,
      weightedScore: '90.0000',
      overallComment: 'Great work',
      createdById: judge3Id,
      criterionScores: {
        create: [
          {
            id: 'cs_sub_3_1',
            criterionId: crit1.id,
            criterionName: crit1.name,
            criterionMaxScore: crit1.maxScore,
            criterionWeightBps: crit1.weightBps,
            rawScore: '9.00',
            comment: null,
          },
        ],
      },
    },
  });

  return {
    adminOwnerId,
    otherAdminId,
    superAdminId,
    talentId,
    judge1Id,
    judge2Id,
    judge3Id,
    competitionId: competition.id,
    submissionId: submission.id,
    otherSubmissionId: otherSubmission.id,
    crit1Id: crit1.id,
    score1Id: score1.id,
  };
}

test('admin controller enforces RBAC, no-store headers, and route metadata for finalized scores list', () => {
  const reflector = new Reflector();
  const roles = reflector.get(ROLES_KEY, CompetitionsAdminController);
  const permissions = reflector.get(PERMISSIONS_KEY, CompetitionsAdminController);

  assert.deepEqual(roles, [UserRole.ADMIN, UserRole.SUPER_ADMIN]);
  assert.deepEqual(permissions, ['admin:access', 'competition:manage']);

  const method = CompetitionsAdminController.prototype.listSubmissionScores;
  assert.equal(
    Reflect.getMetadata('path', method),
    ':competitionId/submissions/:submissionId/scores',
  );
  assert.deepEqual(Reflect.getMetadata('__headers__', method), [
    { name: 'Cache-Control', value: 'no-store, max-age=0, must-revalidate' },
  ]);

  const guard = new RbacGuard(reflector, new RbacService({}));
  assert.throws(
    () =>
      guard.canActivate({
        getClass: () => CompetitionsAdminController,
        getHandler: () => method,
        switchToHttp: () => ({
          getRequest: () => ({}),
        }),
      }),
    /Authentication required/,
  );
  assert.throws(
    () =>
      guard.canActivate({
        getClass: () => CompetitionsAdminController,
        getHandler: () => method,
        switchToHttp: () => ({
          getRequest: () => ({ authUser: makeAuthUser('u_talent', UserRole.TALENT) }),
        }),
      }),
    ForbiddenException,
  );
  assert.equal(
    guard.canActivate({
      getClass: () => CompetitionsAdminController,
      getHandler: () => method,
      switchToHttp: () => ({
        getRequest: () => ({ authUser: makeAuthUser('u_admin', UserRole.ADMIN) }),
      }),
    }),
    true,
  );
});

test('listAdminSubmissionFinalizedScores enforces ownership, COI, privacy, stable labels, and reads latest revision after correction', async () => {
  const db = await createIsolatedDatabase();
  try {
    const fx = await seedFixture(db.prisma);
    const service = new CompetitionsJudgingService(
      db.prisma,
      new CompetitionEligibilityService(db.prisma),
    );

    const ownerUser = makeAuthUser(fx.adminOwnerId, UserRole.ADMIN);
    const otherAdmin = makeAuthUser(fx.otherAdminId, UserRole.ADMIN);
    const superAdmin = makeAuthUser(fx.superAdminId, UserRole.SUPER_ADMIN, [
      'competition:manage_all',
    ]);
    const conflictedSuperAdmin = makeAuthUser(fx.talentId, UserRole.SUPER_ADMIN, [
      'competition:manage_all',
    ]);

    await assert.rejects(
      () =>
        service.listAdminSubmissionFinalizedScores(otherAdmin, fx.competitionId, fx.submissionId),
      ForbiddenException,
    );
    await assert.rejects(
      () =>
        service.listAdminSubmissionFinalizedScores(
          ownerUser,
          fx.competitionId,
          fx.otherSubmissionId,
        ),
      NotFoundException,
    );
    await assert.rejects(
      () =>
        service.listAdminSubmissionFinalizedScores(
          conflictedSuperAdmin,
          fx.competitionId,
          fx.submissionId,
        ),
      ConflictException,
    );

    const initialResult = await service.listAdminSubmissionFinalizedScores(
      ownerUser,
      fx.competitionId,
      fx.submissionId,
    );

    assert.equal(initialResult.competitionId, fx.competitionId);
    assert.equal(initialResult.submissionId, fx.submissionId);
    assert.equal(initialResult.competitionStatus, CompetitionStatus.PUBLISHED);
    assert.equal(initialResult.submissionStatus, CompetitionSubmissionStatus.LOCKED);
    assert.equal(initialResult.scores.length, 2);

    assert.equal(initialResult.scores[0].submissionScoreId, fx.score1Id);
    assert.equal(initialResult.scores[0].judgeLabel, 'Judge #1');
    assert.equal(initialResult.scores[0].currentRevision.revisionNumber, 1);
    assert.equal(initialResult.scores[0].currentRevision.weightedScore, '80.0000');
    assert.equal(initialResult.scores[0].criterionScores[0].rawScore, '8.00');
    assert.equal(initialResult.scores[1].judgeLabel, 'Judge #2');
    assert.equal(initialResult.scores[1].currentRevision.weightedScore, '90.0000');

    // Privacy: no judge PII, createdById, or draft-only text
    const serialized = JSON.stringify(initialResult);
    assert.equal(serialized.includes(fx.judge1Id), false);
    assert.equal(serialized.includes(fx.judge2Id), false);
    assert.equal(serialized.includes(fx.judge3Id), false);
    assert.equal(serialized.includes('Secret Judge'), false);
    assert.equal(serialized.includes('secret@example.test'), false);
    assert.equal(serialized.includes('createdById'), false);
    assert.equal(serialized.includes('Unfinished draft'), false);

    // Apply an admin score correction and verify read reflects revision 2 with same stable label
    await service.correctSubmissionScore(
      superAdmin,
      fx.competitionId,
      fx.submissionId,
      fx.score1Id,
      {
        expectedRevisionNumber: 1,
        reason: 'Arithmetic review',
        items: [{ criterionId: fx.crit1Id, rawScore: '9.50', comment: 'Adjusted' }],
      },
    );

    const afterCorrection = await service.listAdminSubmissionFinalizedScores(
      superAdmin,
      fx.competitionId,
      fx.submissionId,
    );
    assert.equal(afterCorrection.scores.length, 2);
    assert.equal(afterCorrection.scores[0].submissionScoreId, fx.score1Id);
    assert.equal(afterCorrection.scores[0].judgeLabel, 'Judge #1');
    assert.equal(afterCorrection.scores[0].currentRevision.revisionNumber, 2);
    assert.equal(
      afterCorrection.scores[0].currentRevision.revisionType,
      SubmissionScoreRevisionType.ADMIN_CORRECTION,
    );
    assert.equal(afterCorrection.scores[0].currentRevision.previousRevisionId, 'rev_sub_1_1');
    assert.equal(afterCorrection.scores[0].currentRevision.weightedScore, '95.0000');
    assert.equal(afterCorrection.scores[0].currentRevision.correctionReason, 'Arithmetic review');
    assert.equal(afterCorrection.scores[0].criterionScores[0].rawScore, '9.50');

    // Read-only verification: audit log count did not change on read
    const auditLogsBefore = await db.prisma.judgingAuditLog.count({
      where: { competitionId: fx.competitionId },
    });
    await service.listAdminSubmissionFinalizedScores(ownerUser, fx.competitionId, fx.submissionId);
    const auditLogsAfter = await db.prisma.judgingAuditLog.count({
      where: { competitionId: fx.competitionId },
    });
    assert.equal(auditLogsAfter, auditLogsBefore);
  } finally {
    await db.cleanup();
  }
});
