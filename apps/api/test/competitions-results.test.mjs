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
  CompetitionAuditAction,
  CompetitionJudgeStatus,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionStatus,
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
  JudgeConflictDeclarationStatus,
  JudgingAuditAction,
  PrismaClient,
  ProfileVisibility,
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
import { CompetitionsResultsService } from '../dist/competitions/competitions-results.service.js';
import { CorrectSubmissionScoreDto } from '../dist/competitions/dto/correct-submission-score.dto.js';
import { PublishCompetitionResultsDto } from '../dist/competitions/dto/publish-competition-results.dto.js';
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

  const dbName = `talent_hunt_test_663_${crypto.randomBytes(4).toString('hex')}`;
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

function createExecutionContext(handler, req) {
  return {
    getHandler: () => handler,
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

function transformPublishDto(payload) {
  return dtoPipe.transform(payload, { type: 'body', metatype: PublishCompetitionResultsDto });
}

function transformCorrectionDto(payload) {
  return dtoPipe.transform(payload, { type: 'body', metatype: CorrectSubmissionScoreDto });
}

test('Admin results preview/publish guards enforce auth, RBAC, and OriginCsrfGuard', async () => {
  const reflector = new Reflector();
  const rbacGuard = new RbacGuard(reflector, new RbacService({}));
  const csrfGuard = new OriginCsrfGuard({ get: () => 'http://localhost:3000' });
  const sessionGuard = new SessionAuthGuard({
    getCookieConfig: () => ({ cookieName: 'th_session' }),
    validateSessionToken: async () => null,
  });

  for (const handler of [
    CompetitionsAdminController.prototype.previewResults,
    CompetitionsAdminController.prototype.publishResults,
  ]) {
    await assert.rejects(
      () =>
        sessionGuard.canActivate(
          createExecutionContext(handler, { headers: {}, cookies: {}, method: 'POST' }),
        ),
      UnauthorizedException,
    );

    assert.throws(
      () =>
        rbacGuard.canActivate(
          createExecutionContext(handler, {
            authUser: makeAuthUser('judge_1', UserRole.JUDGE, ['competition:view_assigned']),
          }),
        ),
      ForbiddenException,
    );

    assert.equal(
      rbacGuard.canActivate(
        createExecutionContext(handler, {
          authUser: makeAuthUser('admin_ok', UserRole.ADMIN, [
            'admin:access',
            'competition:manage',
          ]),
        }),
      ),
      true,
    );
  }

  assert.throws(
    () =>
      csrfGuard.canActivate(
        createExecutionContext(CompetitionsAdminController.prototype.publishResults, {
          method: 'POST',
          headers: { origin: 'https://evil.example.com', host: 'localhost:4000' },
        }),
      ),
    ForbiddenException,
  );
});

test('Official results preview, publication, ranking ties, blockers, concurrency, rollback, and public privacy (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();
  try {
    const eligibilityService = new CompetitionEligibilityService(prisma);
    const judgingService = new CompetitionsJudgingService(prisma, eligibilityService);
    const resultsService = new CompetitionsResultsService(prisma);

    await prisma.user.createMany({
      data: [
        {
          id: 'adm_owner',
          fullName: 'Owner Admin',
          email: 'adm-owner@example.test',
          passwordHash: 'hash',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'adm_other',
          fullName: 'Other Admin',
          email: 'adm-other@example.test',
          passwordHash: 'hash',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'super_coi',
          fullName: 'Super COI',
          email: 'super-coi@example.test',
          passwordHash: 'hash',
          role: UserRole.SUPER_ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_pub',
          fullName: 'Public Talent',
          email: 'tal-pub@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_priv',
          fullName: 'Private Talent',
          email: 'tal-priv@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_3',
          fullName: 'Third Talent',
          email: 'tal-3@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_dq',
          fullName: 'DQ Talent',
          email: 'tal-dq@example.test',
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

    await prisma.userProfile.createMany({
      data: [
        {
          userId: 'tal_pub',
          displayName: 'Public Star',
          username: 'public_star',
          visibility: ProfileVisibility.PUBLIC,
        },
        {
          userId: 'tal_priv',
          displayName: 'Hidden Star',
          username: 'hidden_star',
          visibility: ProfileVisibility.PRIVATE,
        },
        {
          userId: 'tal_3',
          displayName: 'Third Star',
          username: 'third_star',
          visibility: ProfileVisibility.PUBLIC,
        },
      ],
    });

    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const comp = await prisma.competition.create({
      data: {
        id: 'comp_pub1',
        slug: 'official-results-comp',
        title: 'Official Results Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_owner',
        registrationStart: new Date(now - 6 * day),
        registrationEnd: new Date(now - 4 * day),
        competitionStart: new Date(now - 5 * day),
        submissionEnd: new Date(now - 3 * day),
        judgingStart: new Date(now - 2 * day),
        judgingEnd: new Date(now - 1 * day),
        competitionEnd: new Date(now + 1 * day),
      },
    });

    await prisma.competitionRegistration.createMany({
      data: [
        {
          id: 'reg_a',
          competitionId: comp.id,
          userId: 'tal_pub',
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        {
          id: 'reg_b',
          competitionId: comp.id,
          userId: 'tal_priv',
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        {
          id: 'reg_c',
          competitionId: comp.id,
          userId: 'tal_3',
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        {
          id: 'reg_dq',
          competitionId: comp.id,
          userId: 'tal_dq',
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          status: CompetitionRegistrationStatus.DISQUALIFIED,
        },
      ],
    });

    await prisma.competitionSubmission.createMany({
      data: [
        {
          id: 'sub_a_first',
          competitionId: comp.id,
          registrationId: 'reg_a',
          createdById: 'tal_pub',
          submittedById: 'tal_pub',
          title: 'Submission A',
          summary: 'Summary A',
          status: CompetitionSubmissionStatus.SUBMITTED,
          currentVersion: 1,
          submittedAt: new Date(now - 3 * day),
        },
        {
          id: 'sub_b_second',
          competitionId: comp.id,
          registrationId: 'reg_b',
          createdById: 'tal_priv',
          submittedById: 'tal_priv',
          title: 'Submission B',
          summary: 'Summary B',
          status: CompetitionSubmissionStatus.SUBMITTED,
          currentVersion: 1,
          submittedAt: new Date(now - 3 * day),
        },
        {
          id: 'sub_c_third',
          competitionId: comp.id,
          registrationId: 'reg_c',
          createdById: 'tal_3',
          submittedById: 'tal_3',
          title: 'Submission C',
          summary: 'Summary C',
          status: CompetitionSubmissionStatus.SUBMITTED,
          currentVersion: 1,
          submittedAt: new Date(now - 3 * day),
        },
        {
          id: 'sub_dq',
          competitionId: comp.id,
          registrationId: 'reg_dq',
          createdById: 'tal_dq',
          submittedById: 'tal_dq',
          title: 'Submission DQ',
          summary: 'Summary DQ',
          status: CompetitionSubmissionStatus.DISQUALIFIED,
          currentVersion: 1,
          submittedAt: new Date(now - 3 * day),
          disqualifiedAt: new Date(now - 2 * day),
          disqualifiedById: 'adm_owner',
          disqualificationReason: 'Rule violation',
        },
      ],
    });

    await prisma.competitionSubmissionVersion.createMany({
      data: [
        {
          id: 'ver_a',
          submissionId: 'sub_a_first',
          versionNumber: 1,
          title: 'Submission A',
          summary: 'Summary A',
          externalLinksJson: [],
          mediaSnapshotJson: [],
          submittedByUserId: 'tal_pub',
          submittedAt: new Date(now - 3 * day),
        },
        {
          id: 'ver_b',
          submissionId: 'sub_b_second',
          versionNumber: 1,
          title: 'Submission B',
          summary: 'Summary B',
          externalLinksJson: [],
          mediaSnapshotJson: [],
          submittedByUserId: 'tal_priv',
          submittedAt: new Date(now - 3 * day),
        },
        {
          id: 'ver_c',
          submissionId: 'sub_c_third',
          versionNumber: 1,
          title: 'Submission C',
          summary: 'Summary C',
          externalLinksJson: [],
          mediaSnapshotJson: [],
          submittedByUserId: 'tal_3',
          submittedAt: new Date(now - 3 * day),
        },
      ],
    });

    for (const [subId, verId] of [
      ['sub_a_first', 'ver_a'],
      ['sub_b_second', 'ver_b'],
      ['sub_c_third', 'ver_c'],
    ]) {
      await prisma.competitionSubmission.update({
        where: { id: subId },
        data: {
          status: CompetitionSubmissionStatus.LOCKED,
          lockedAt: new Date(now - 2 * day),
          lockedVersionId: verId,
        },
      });
    }

    await prisma.evaluationCriterion.create({
      data: {
        id: 'crit_pub_1',
        competitionId: comp.id,
        name: 'Overall',
        maxScore: 100,
        weightBps: 10000,
        sortOrder: 0,
      },
    });

    await prisma.competitionJudge.createMany({
      data: [
        {
          id: 'cj_p1',
          competitionId: comp.id,
          userId: 'judge_1',
          status: CompetitionJudgeStatus.ACTIVE,
          assignedById: 'adm_owner',
        },
        {
          id: 'cj_p2',
          competitionId: comp.id,
          userId: 'judge_2',
          status: CompetitionJudgeStatus.ACTIVE,
          assignedById: 'adm_owner',
        },
      ],
    });

    // Assign 2 judges to sub_a_first and sub_b_second, and initially only 1 judge to sub_c_third
    await prisma.submissionJudgeAssignment.createMany({
      data: [
        {
          id: 'as_a1',
          competitionId: comp.id,
          submissionId: 'sub_a_first',
          competitionJudgeId: 'cj_p1',
          status: SubmissionJudgeAssignmentStatus.COMPLETED,
          assignedById: 'adm_owner',
        },
        {
          id: 'as_a2',
          competitionId: comp.id,
          submissionId: 'sub_a_first',
          competitionJudgeId: 'cj_p2',
          status: SubmissionJudgeAssignmentStatus.COMPLETED,
          assignedById: 'adm_owner',
        },
        {
          id: 'as_b1',
          competitionId: comp.id,
          submissionId: 'sub_b_second',
          competitionJudgeId: 'cj_p1',
          status: SubmissionJudgeAssignmentStatus.COMPLETED,
          assignedById: 'adm_owner',
        },
        {
          id: 'as_b2',
          competitionId: comp.id,
          submissionId: 'sub_b_second',
          competitionJudgeId: 'cj_p2',
          status: SubmissionJudgeAssignmentStatus.COMPLETED,
          assignedById: 'adm_owner',
        },
        {
          id: 'as_c1',
          competitionId: comp.id,
          submissionId: 'sub_c_third',
          competitionJudgeId: 'cj_p1',
          status: SubmissionJudgeAssignmentStatus.COMPLETED,
          assignedById: 'adm_owner',
        },
        {
          id: 'as_c2',
          competitionId: comp.id,
          submissionId: 'sub_c_third',
          competitionJudgeId: 'cj_p2',
          status: SubmissionJudgeAssignmentStatus.IN_PROGRESS,
          assignedById: 'adm_owner',
        },
      ],
    });

    await prisma.submissionScore.createMany({
      data: [
        {
          id: 'score_a1_1',
          assignmentId: 'as_a1',
          competitionId: comp.id,
          submissionId: 'sub_a_first',
          judgeId: 'cj_p1',
          lockedVersionId: 'ver_a',
        },
        {
          id: 'score_a2_1',
          assignmentId: 'as_a2',
          competitionId: comp.id,
          submissionId: 'sub_a_first',
          judgeId: 'cj_p2',
          lockedVersionId: 'ver_a',
        },
        {
          id: 'score_b1_1',
          assignmentId: 'as_b1',
          competitionId: comp.id,
          submissionId: 'sub_b_second',
          judgeId: 'cj_p1',
          lockedVersionId: 'ver_b',
        },
        {
          id: 'score_b2_1',
          assignmentId: 'as_b2',
          competitionId: comp.id,
          submissionId: 'sub_b_second',
          judgeId: 'cj_p2',
          lockedVersionId: 'ver_b',
        },
        {
          id: 'score_c1_1',
          assignmentId: 'as_c1',
          competitionId: comp.id,
          submissionId: 'sub_c_third',
          judgeId: 'cj_p1',
          lockedVersionId: 'ver_c',
        },
        {
          id: 'score_c2_1',
          assignmentId: 'as_c2',
          competitionId: comp.id,
          submissionId: 'sub_c_third',
          judgeId: 'cj_p2',
          lockedVersionId: 'ver_c',
        },
      ],
    });

    // sub_a_first has ADMIN_CORRECTION (85.1235) superseding 80.0000 + judge2 85.1234 -> avg 85.12345 -> ROUND 85.1235
    const revA1Old = await prisma.submissionScoreRevision.create({
      data: {
        id: 'rev_a1_1',
        submissionScoreId: 'score_a1_1',
        competitionId: comp.id,
        revisionNumber: 1,
        revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
        status: SubmissionScoreRevisionStatus.FINALIZED,
        weightedScore: '80.0000',
        createdById: 'judge_1',
      },
    });
    const revA1Final = await prisma.$transaction(async (tx) => {
      await tx.submissionScoreRevision.update({
        where: { id: revA1Old.id },
        data: { status: SubmissionScoreRevisionStatus.SUPERSEDED },
      });
      return tx.submissionScoreRevision.create({
        data: {
          id: 'rev_a1_2',
          submissionScoreId: 'score_a1_1',
          competitionId: comp.id,
          revisionNumber: 2,
          revisionType: SubmissionScoreRevisionType.ADMIN_CORRECTION,
          status: SubmissionScoreRevisionStatus.FINALIZED,
          previousRevisionId: revA1Old.id,
          weightedScore: '85.1235',
          correctionReason: 'Admin calibration',
          createdById: 'adm_owner',
        },
      });
    });

    await prisma.submissionScoreRevision.createMany({
      data: [
        {
          id: 'rev_a2_1',
          submissionScoreId: 'score_a2_1',
          competitionId: comp.id,
          revisionNumber: 1,
          revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
          status: SubmissionScoreRevisionStatus.FINALIZED,
          weightedScore: '85.1234',
          createdById: 'judge_2',
        },
        {
          id: 'rev_b1_1',
          submissionScoreId: 'score_b1_1',
          competitionId: comp.id,
          revisionNumber: 1,
          revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
          status: SubmissionScoreRevisionStatus.FINALIZED,
          weightedScore: '85.1235',
          createdById: 'judge_1',
        },
        {
          id: 'rev_b2_1',
          submissionScoreId: 'score_b2_1',
          competitionId: comp.id,
          revisionNumber: 1,
          revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
          status: SubmissionScoreRevisionStatus.FINALIZED,
          weightedScore: '85.1234',
          createdById: 'judge_2',
        },
        {
          id: 'rev_c1_1',
          submissionScoreId: 'score_c1_1',
          competitionId: comp.id,
          revisionNumber: 1,
          revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
          status: SubmissionScoreRevisionStatus.FINALIZED,
          weightedScore: '70.0000',
          createdById: 'judge_1',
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

    // Non-creator ADMIN rejected on preview and publish
    await assert.rejects(
      () => resultsService.previewResults(otherAdmin, comp.id),
      ForbiddenException,
    );
    await assert.rejects(
      () => resultsService.publishResults(otherAdmin, comp.id),
      ForbiddenException,
    );

    // Public results unavailable while PUBLISHED
    await assert.rejects(() => resultsService.getPublicResults(comp.slug), NotFoundException);

    // Before judgingEnd: preview shows blocker, publish rejects
    const earlyPreview = await resultsService.previewResults(
      ownerAdmin,
      comp.id,
      new Date(comp.judgingEnd.getTime() - 1000),
    );
    assert.equal(earlyPreview.canPublish, false);
    assert.ok(earlyPreview.blockers.some((b) => b.code === 'JUDGING_NOT_ENDED'));
    await assert.rejects(
      () =>
        resultsService.publishResults(
          ownerAdmin,
          comp.id,
          {},
          new Date(comp.judgingEnd.getTime() - 1000),
        ),
      ConflictException,
    );

    // Unfinished assignment on sub_c_third blocks publication
    const unfinishedPreview = await resultsService.previewResults(ownerAdmin, comp.id);
    assert.equal(unfinishedPreview.canPublish, false);
    assert.ok(unfinishedPreview.blockers.some((b) => b.code === 'UNFINISHED_ASSIGNMENTS'));
    await assert.rejects(
      () => resultsService.publishResults(ownerAdmin, comp.id),
      ConflictException,
    );

    // Complete as_c2 + add PENDING_REVIEW conflict -> blocked by PENDING_CONFLICTS
    await prisma.submissionJudgeAssignment.update({
      where: { id: 'as_c2' },
      data: { status: SubmissionJudgeAssignmentStatus.COMPLETED },
    });
    await prisma.submissionScoreRevision.create({
      data: {
        id: 'rev_c2_1',
        submissionScoreId: 'score_c2_1',
        competitionId: comp.id,
        revisionNumber: 1,
        revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
        status: SubmissionScoreRevisionStatus.FINALIZED,
        weightedScore: '75.0000',
        createdById: 'judge_2',
      },
    });
    const pendingConflict = await prisma.judgeConflictDeclaration.create({
      data: {
        id: 'conf_p1',
        competitionId: comp.id,
        submissionId: 'sub_c_third',
        assignmentId: 'as_c2',
        judgeId: 'cj_p2',
        reason: 'Pending check',
        status: JudgeConflictDeclarationStatus.PENDING_REVIEW,
      },
    });
    const conflictPreview = await resultsService.previewResults(ownerAdmin, comp.id);
    assert.equal(conflictPreview.canPublish, false);
    assert.ok(conflictPreview.blockers.some((b) => b.code === 'PENDING_CONFLICTS'));
    await assert.rejects(
      () => resultsService.publishResults(ownerAdmin, comp.id),
      ConflictException,
    );

    // Clear conflict -> preview succeeds with zero writes and 1, 1, 3 tie ranking
    await prisma.judgeConflictDeclaration.update({
      where: { id: pendingConflict.id },
      data: { status: JudgeConflictDeclarationStatus.CLEARED, reviewedById: 'adm_owner' },
    });

    const readyPreview = await resultsService.previewResults(ownerAdmin, comp.id);
    assert.equal(readyPreview.canPublish, true);
    assert.equal(readyPreview.blockers.length, 0);
    assert.equal(readyPreview.results.length, 3);
    assert.deepEqual(
      readyPreview.results.map((r) => ({
        submissionId: r.submissionId,
        rank: r.rank,
        aggregatedScore: r.aggregatedScore,
        judgeCount: r.judgeCount,
      })),
      [
        { submissionId: 'sub_a_first', rank: 1, aggregatedScore: '85.1235', judgeCount: 2 },
        { submissionId: 'sub_b_second', rank: 1, aggregatedScore: '85.1235', judgeCount: 2 },
        { submissionId: 'sub_c_third', rank: 3, aggregatedScore: '72.5000', judgeCount: 2 },
      ],
    );
    assert.equal(await prisma.competitionResult.count({ where: { competitionId: comp.id } }), 0);

    // Invalid award target rejected
    await assert.rejects(
      async () =>
        resultsService.publishResults(
          ownerAdmin,
          comp.id,
          await transformPublishDto({
            awards: [{ submissionId: 'sub_unknown_1', awardTitle: 'Winner' }],
          }),
        ),
      BadRequestException,
    );

    // Publish results with optional award title on sub_a_first
    const published = await resultsService.publishResults(
      ownerAdmin,
      comp.id,
      await transformPublishDto({
        awards: [{ submissionId: 'sub_a_first', awardTitle: 'Grand Champion' }],
      }),
    );
    assert.equal(published.status, CompetitionStatus.COMPLETED);
    assert.equal(published.resultCount, 3);
    assert.equal(published.results[0].awardTitle, 'Grand Champion');
    assert.equal(published.results[1].awardTitle, null);
    assert.equal(published.results[2].rank, 3);

    // Source revision for sc_a1 points to ADMIN_CORRECTION revision rev_a1_2, never SUPERSEDED rev_a1_1
    const srcForA1 = await prisma.competitionResultSourceRevision.findFirstOrThrow({
      where: { competitionId: comp.id, submissionScoreId: 'score_a1_1' },
    });
    assert.equal(srcForA1.revisionId, revA1Final.id);
    assert.equal(srcForA1.weightedScore.toFixed(4), '85.1235');

    // Duplicate publication rejected (409)
    await assert.rejects(
      () => resultsService.publishResults(ownerAdmin, comp.id),
      ConflictException,
    );

    // Post-completion score correction blocked (409)
    await assert.rejects(
      async () =>
        judgingService.correctSubmissionScore(
          ownerAdmin,
          comp.id,
          'sub_a_first',
          'score_a1_1',
          await transformCorrectionDto({
            expectedRevisionNumber: 2,
            reason: 'Late correction',
            overallComment: 'Should fail',
          }),
        ),
      ConflictException,
    );

    // Public results visible after COMPLETED, respects PRIVATE profile visibility, leaks no private judge data
    const publicResults = await resultsService.getPublicResults(comp.slug);
    assert.equal(publicResults.competition.status, CompetitionStatus.COMPLETED);
    assert.equal(publicResults.results.length, 3);
    assert.equal(publicResults.results[0].participantDisplayName, 'Public Star');
    assert.equal(publicResults.results[0].participantUsername, 'public_star');
    assert.equal(publicResults.results[0].awardTitle, 'Grand Champion');
    assert.equal(publicResults.results[1].participantDisplayName, 'Private Participant');
    assert.equal(publicResults.results[1].participantUsername, null);
    const serializedPublic = JSON.stringify(publicResults);
    assert.equal(serializedPublic.includes('judge_1'), false);
    assert.equal(serializedPublic.includes('rev_a1_2'), false);
    assert.equal(serializedPublic.includes('Admin calibration'), false);

    // Audit records written
    assert.equal(
      await prisma.competitionAuditLog.count({
        where: { competitionId: comp.id, action: CompetitionAuditAction.RESULTS_PUBLISHED },
      }),
      1,
    );
    assert.equal(
      await prisma.judgingAuditLog.count({
        where: { competitionId: comp.id, action: JudgingAuditAction.RESULTS_PUBLISHED },
      }),
      1,
    );

    // Second competition: test COI on SUPER_ADMIN, insufficient judges, concurrent publish, and rollback
    const comp2 = await prisma.competition.create({
      data: {
        id: 'comp_pub2',
        slug: 'official-results-comp-2',
        title: 'Official Results Comp 2',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.TEAM,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_owner',
        registrationStart: new Date(now - 6 * day),
        registrationEnd: new Date(now - 4 * day),
        competitionStart: new Date(now - 5 * day),
        submissionEnd: new Date(now - 3 * day),
        judgingStart: new Date(now - 2 * day),
        judgingEnd: new Date(now - 1 * day),
        competitionEnd: new Date(now + 1 * day),
      },
    });
    const team2 = await prisma.competitionTeam.create({
      data: {
        id: 'team_pub2',
        competitionId: comp2.id,
        name: 'Team Pub 2',
        normalizedName: 'team pub 2',
        leaderId: 'tal_pub',
        status: CompetitionTeamStatus.REGISTERED,
      },
    });
    await prisma.competitionTeamMember.createMany({
      data: [
        {
          competitionId: comp2.id,
          teamId: team2.id,
          userId: 'tal_pub',
          role: 'LEADER',
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        {
          competitionId: comp2.id,
          teamId: team2.id,
          userId: 'super_coi',
          role: 'MEMBER',
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
      ],
    });
    await prisma.competitionRegistration.create({
      data: {
        id: 'reg_pub2',
        competitionId: comp2.id,
        teamId: team2.id,
        registrationType: CompetitionRegistrationType.TEAM,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    await prisma.competitionSubmission.create({
      data: {
        id: 'sub_pub2',
        competitionId: comp2.id,
        registrationId: 'reg_pub2',
        createdById: 'tal_pub',
        submittedById: 'tal_pub',
        title: 'Team Sub 2',
        summary: 'Summary',
        status: CompetitionSubmissionStatus.SUBMITTED,
        currentVersion: 1,
        submittedAt: new Date(now - 3 * day),
      },
    });
    await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_pub2',
        submissionId: 'sub_pub2',
        versionNumber: 1,
        title: 'Team Sub 2',
        summary: 'Summary',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'tal_pub',
        submittedAt: new Date(now - 3 * day),
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: 'sub_pub2' },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: new Date(now - 2 * day),
        lockedVersionId: 'ver_pub2',
      },
    });
    await prisma.evaluationCriterion.create({
      data: {
        id: 'crit_pub2',
        competitionId: comp2.id,
        name: 'Overall',
        maxScore: 100,
        weightBps: 10000,
        sortOrder: 0,
      },
    });
    await prisma.competitionJudge.createMany({
      data: [
        {
          id: 'cj_p2_1',
          competitionId: comp2.id,
          userId: 'judge_1',
          status: CompetitionJudgeStatus.ACTIVE,
          assignedById: 'adm_owner',
        },
        {
          id: 'cj_p2_2',
          competitionId: comp2.id,
          userId: 'judge_2',
          status: CompetitionJudgeStatus.ACTIVE,
          assignedById: 'adm_owner',
        },
      ],
    });
    await prisma.submissionJudgeAssignment.create({
      data: {
        id: 'as_p2_1',
        competitionId: comp2.id,
        submissionId: 'sub_pub2',
        competitionJudgeId: 'cj_p2_1',
        status: SubmissionJudgeAssignmentStatus.COMPLETED,
        assignedById: 'adm_owner',
      },
    });
    await prisma.submissionScore.create({
      data: {
        id: 'score_p2_1',
        assignmentId: 'as_p2_1',
        competitionId: comp2.id,
        submissionId: 'sub_pub2',
        judgeId: 'cj_p2_1',
        lockedVersionId: 'ver_pub2',
      },
    });
    await prisma.submissionScoreRevision.create({
      data: {
        id: 'rev_p2_1',
        submissionScoreId: 'score_p2_1',
        competitionId: comp2.id,
        revisionNumber: 1,
        revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
        status: SubmissionScoreRevisionStatus.FINALIZED,
        weightedScore: '88.0000',
        createdById: 'judge_1',
      },
    });

    // SUPER_ADMIN with competition:manage_all blocked by personal COI
    const superCoiUser = makeAuthUser('super_coi', UserRole.SUPER_ADMIN, [
      'admin:access',
      'competition:manage',
      'competition:manage_all',
    ]);
    await assert.rejects(
      () => resultsService.publishResults(superCoiUser, comp2.id),
      ConflictException,
    );

    // Only 1 judge finalized -> blocked by INSUFFICIENT_FINALIZED_SCORES
    const previewOneJudge = await resultsService.previewResults(ownerAdmin, comp2.id);
    assert.equal(previewOneJudge.canPublish, false);
    assert.ok(previewOneJudge.blockers.some((b) => b.code === 'INSUFFICIENT_FINALIZED_SCORES'));

    // Add 2nd judge finalized score
    await prisma.submissionJudgeAssignment.create({
      data: {
        id: 'as_p2_2',
        competitionId: comp2.id,
        submissionId: 'sub_pub2',
        competitionJudgeId: 'cj_p2_2',
        status: SubmissionJudgeAssignmentStatus.COMPLETED,
        assignedById: 'adm_owner',
      },
    });
    await prisma.submissionScore.create({
      data: {
        id: 'score_p2_2',
        assignmentId: 'as_p2_2',
        competitionId: comp2.id,
        submissionId: 'sub_pub2',
        judgeId: 'cj_p2_2',
        lockedVersionId: 'ver_pub2',
      },
    });
    await prisma.submissionScoreRevision.create({
      data: {
        id: 'rev_p2_2',
        submissionScoreId: 'score_p2_2',
        competitionId: comp2.id,
        revisionNumber: 1,
        revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
        status: SubmissionScoreRevisionStatus.FINALIZED,
        weightedScore: '92.0000',
        createdById: 'judge_2',
      },
    });

    // Atomic rollback when audit write fails
    const failingResultsService = new CompetitionsResultsService({
      $transaction: async (fn) =>
        prisma.$transaction(async (tx) => {
          const proxyTx = new Proxy(tx, {
            get(target, prop) {
              if (prop === 'judgingAuditLog') {
                return {
                  create: async () => {
                    throw new Error('Simulated results audit failure');
                  },
                };
              }
              return target[prop];
            },
          });
          return fn(proxyTx);
        }),
    });
    await assert.rejects(
      () => failingResultsService.publishResults(ownerAdmin, comp2.id),
      /Simulated results audit failure/,
    );
    assert.equal(
      (await prisma.competition.findUniqueOrThrow({ where: { id: comp2.id } })).status,
      CompetitionStatus.PUBLISHED,
    );
    assert.equal(await prisma.competitionResult.count({ where: { competitionId: comp2.id } }), 0);

    // Concurrent publishResults vs publishResults: exactly 1 succeeds, 1 fails with ConflictException
    const [p1, p2] = await Promise.allSettled([
      resultsService.publishResults(ownerAdmin, comp2.id),
      resultsService.publishResults(ownerAdmin, comp2.id),
    ]);
    const okPublish = [p1, p2].filter((r) => r.status === 'fulfilled');
    const failPublish = [p1, p2].filter((r) => r.status === 'rejected');
    assert.equal(okPublish.length, 1);
    assert.equal(failPublish.length, 1);
    assert.ok(failPublish[0].reason instanceof ConflictException);
    assert.equal(okPublish[0].value.results[0].aggregatedScore, '90.0000');
  } finally {
    await cleanup();
  }
});
