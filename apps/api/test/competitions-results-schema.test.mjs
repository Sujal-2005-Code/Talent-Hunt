import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  AccountStatus,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionStatus,
  PrismaClient,
  SubmissionJudgeAssignmentStatus,
  SubmissionScoreRevisionStatus,
  SubmissionScoreRevisionType,
  UserRole,
} from '@prisma/client';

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

  const dbName = `talent_hunt_test_662_${crypto.randomBytes(4).toString('hex')}`;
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

test('Official results database foundation enforces composite ownership FKs, bounds, immutability, publisher SetNull, and PUBLISHED insert guard (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();
  try {
    const migrations = await prisma.$queryRaw`
      SELECT migration_name, finished_at
      FROM "_prisma_migrations"
      WHERE migration_name = '20261224131500_add_competition_results_foundation'
    `;
    assert.equal(migrations.length, 1);
    assert.ok(migrations[0].finished_at instanceof Date);

    await prisma.user.createMany({
      data: [
        {
          id: 'adm_r1',
          fullName: 'Results Admin',
          email: 'adm-r1@example.test',
          passwordHash: 'hash',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_r1',
          fullName: 'Talent One',
          email: 'tal-r1@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_r2',
          fullName: 'Talent Two',
          email: 'tal-r2@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_r1',
          fullName: 'Judge One',
          email: 'judge-r1@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_r2',
          fullName: 'Judge Two',
          email: 'judge-r2@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
      ],
    });

    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const comp1 = await prisma.competition.create({
      data: {
        id: 'comp_r1',
        slug: 'results-comp-1',
        title: 'Results Comp 1',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_r1',
        registrationStart: new Date(now - 6 * day),
        registrationEnd: new Date(now - 4 * day),
        competitionStart: new Date(now - 5 * day),
        submissionEnd: new Date(now - 3 * day),
        judgingStart: new Date(now - 2 * day),
        judgingEnd: new Date(now - 1 * day),
        competitionEnd: new Date(now + 1 * day),
      },
    });
    const comp2 = await prisma.competition.create({
      data: {
        id: 'comp_r2',
        slug: 'results-comp-2',
        title: 'Results Comp 2',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_r1',
        registrationStart: new Date(now - 6 * day),
        registrationEnd: new Date(now - 4 * day),
        competitionStart: new Date(now - 5 * day),
        submissionEnd: new Date(now - 3 * day),
        judgingStart: new Date(now - 2 * day),
        judgingEnd: new Date(now - 1 * day),
        competitionEnd: new Date(now + 1 * day),
      },
    });

    const reg1 = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_r1',
        competitionId: comp1.id,
        userId: 'tal_r1',
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const reg2 = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_r2',
        competitionId: comp1.id,
        userId: 'tal_r2',
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const regComp2 = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_r_c2',
        competitionId: comp2.id,
        userId: 'tal_r1',
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });

    const sub1 = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_r1',
        competitionId: comp1.id,
        registrationId: reg1.id,
        createdById: 'tal_r1',
        submittedById: 'tal_r1',
        title: 'Entry 1',
        summary: 'Summary 1',
        status: CompetitionSubmissionStatus.SUBMITTED,
        currentVersion: 1,
        submittedAt: new Date(now - 3 * day),
      },
    });
    const sub2 = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_r2',
        competitionId: comp1.id,
        registrationId: reg2.id,
        createdById: 'tal_r2',
        submittedById: 'tal_r2',
        title: 'Entry 2',
        summary: 'Summary 2',
        status: CompetitionSubmissionStatus.SUBMITTED,
        currentVersion: 1,
        submittedAt: new Date(now - 3 * day),
      },
    });
    const subComp2 = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_r_c2',
        competitionId: comp2.id,
        registrationId: regComp2.id,
        createdById: 'tal_r1',
        submittedById: 'tal_r1',
        title: 'Entry Comp2',
        summary: 'Summary Comp2',
        status: CompetitionSubmissionStatus.SUBMITTED,
        currentVersion: 1,
        submittedAt: new Date(now - 3 * day),
      },
    });

    const ver1 = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_r1',
        submissionId: sub1.id,
        versionNumber: 1,
        title: 'Entry 1',
        summary: 'Summary 1',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'tal_r1',
        submittedAt: new Date(now - 3 * day),
      },
    });
    const ver2 = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_r2',
        submissionId: sub2.id,
        versionNumber: 1,
        title: 'Entry 2',
        summary: 'Summary 2',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'tal_r2',
        submittedAt: new Date(now - 3 * day),
      },
    });
    const verComp2 = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_r_c2',
        submissionId: subComp2.id,
        versionNumber: 1,
        title: 'Entry Comp2',
        summary: 'Summary Comp2',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'tal_r1',
        submittedAt: new Date(now - 3 * day),
      },
    });

    await prisma.competitionSubmission.update({
      where: { id: sub1.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: new Date(now - 2 * day),
        lockedVersionId: ver1.id,
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: sub2.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: new Date(now - 2 * day),
        lockedVersionId: ver2.id,
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: subComp2.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: new Date(now - 2 * day),
        lockedVersionId: verComp2.id,
      },
    });

    await prisma.evaluationCriterion.create({
      data: {
        id: 'crit_r1',
        competitionId: comp1.id,
        name: 'Overall',
        maxScore: 10,
        weightBps: 10000,
        sortOrder: 0,
      },
    });
    await prisma.evaluationCriterion.create({
      data: {
        id: 'crit_r_c2',
        competitionId: comp2.id,
        name: 'Overall',
        maxScore: 10,
        weightBps: 10000,
        sortOrder: 0,
      },
    });

    const cj1 = await prisma.competitionJudge.create({
      data: {
        id: 'cj_r1',
        competitionId: comp1.id,
        userId: 'judge_r1',
        assignedById: 'adm_r1',
      },
    });
    const cj2 = await prisma.competitionJudge.create({
      data: {
        id: 'cj_r2',
        competitionId: comp1.id,
        userId: 'judge_r2',
        assignedById: 'adm_r1',
      },
    });
    const cjComp2 = await prisma.competitionJudge.create({
      data: {
        id: 'cj_r_c2',
        competitionId: comp2.id,
        userId: 'judge_r1',
        assignedById: 'adm_r1',
      },
    });

    const assign1 = await prisma.submissionJudgeAssignment.create({
      data: {
        id: 'assign_r1',
        competitionId: comp1.id,
        submissionId: sub1.id,
        competitionJudgeId: cj1.id,
        status: SubmissionJudgeAssignmentStatus.COMPLETED,
        assignedById: 'adm_r1',
      },
    });
    const assign2 = await prisma.submissionJudgeAssignment.create({
      data: {
        id: 'assign_r2',
        competitionId: comp1.id,
        submissionId: sub1.id,
        competitionJudgeId: cj2.id,
        status: SubmissionJudgeAssignmentStatus.COMPLETED,
        assignedById: 'adm_r1',
      },
    });
    const assignSub2 = await prisma.submissionJudgeAssignment.create({
      data: {
        id: 'assign_r_sub2',
        competitionId: comp1.id,
        submissionId: sub2.id,
        competitionJudgeId: cj1.id,
        status: SubmissionJudgeAssignmentStatus.COMPLETED,
        assignedById: 'adm_r1',
      },
    });
    const assignComp2 = await prisma.submissionJudgeAssignment.create({
      data: {
        id: 'assign_r_c2',
        competitionId: comp2.id,
        submissionId: subComp2.id,
        competitionJudgeId: cjComp2.id,
        status: SubmissionJudgeAssignmentStatus.COMPLETED,
        assignedById: 'adm_r1',
      },
    });

    const score1 = await prisma.submissionScore.create({
      data: {
        id: 'score_r1',
        assignmentId: assign1.id,
        competitionId: comp1.id,
        submissionId: sub1.id,
        judgeId: cj1.id,
        lockedVersionId: ver1.id,
      },
    });
    const score2 = await prisma.submissionScore.create({
      data: {
        id: 'score_r2',
        assignmentId: assign2.id,
        competitionId: comp1.id,
        submissionId: sub1.id,
        judgeId: cj2.id,
        lockedVersionId: ver1.id,
      },
    });
    const scoreSub2 = await prisma.submissionScore.create({
      data: {
        id: 'score_r_sub2',
        assignmentId: assignSub2.id,
        competitionId: comp1.id,
        submissionId: sub2.id,
        judgeId: cj1.id,
        lockedVersionId: ver2.id,
      },
    });
    const scoreComp2 = await prisma.submissionScore.create({
      data: {
        id: 'score_r_c2',
        assignmentId: assignComp2.id,
        competitionId: comp2.id,
        submissionId: subComp2.id,
        judgeId: cjComp2.id,
        lockedVersionId: verComp2.id,
      },
    });

    const rev1Superseded = await prisma.submissionScoreRevision.create({
      data: {
        id: 'rev_r1_1',
        submissionScoreId: score1.id,
        competitionId: comp1.id,
        revisionNumber: 1,
        revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
        status: SubmissionScoreRevisionStatus.FINALIZED,
        weightedScore: '80.0000',
        createdById: 'judge_r1',
      },
    });
    const rev1Final = await prisma.$transaction(async (tx) => {
      await tx.submissionScoreRevision.update({
        where: { id: rev1Superseded.id },
        data: { status: SubmissionScoreRevisionStatus.SUPERSEDED },
      });
      return tx.submissionScoreRevision.create({
        data: {
          id: 'rev_r1_2',
          submissionScoreId: score1.id,
          competitionId: comp1.id,
          revisionNumber: 2,
          revisionType: SubmissionScoreRevisionType.ADMIN_CORRECTION,
          status: SubmissionScoreRevisionStatus.FINALIZED,
          previousRevisionId: rev1Superseded.id,
          weightedScore: '85.0000',
          correctionReason: 'Calibrated',
          createdById: 'adm_r1',
        },
      });
    });
    const rev2Final = await prisma.submissionScoreRevision.create({
      data: {
        id: 'rev_r2_1',
        submissionScoreId: score2.id,
        competitionId: comp1.id,
        revisionNumber: 1,
        revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
        status: SubmissionScoreRevisionStatus.FINALIZED,
        weightedScore: '90.0000',
        createdById: 'judge_r2',
      },
    });
    const revSub2 = await prisma.submissionScoreRevision.create({
      data: {
        id: 'rev_r_sub2',
        submissionScoreId: scoreSub2.id,
        competitionId: comp1.id,
        revisionNumber: 1,
        revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
        status: SubmissionScoreRevisionStatus.FINALIZED,
        weightedScore: '70.0000',
        createdById: 'judge_r1',
      },
    });
    const revComp2 = await prisma.submissionScoreRevision.create({
      data: {
        id: 'rev_r_c2',
        submissionScoreId: scoreComp2.id,
        competitionId: comp2.id,
        revisionNumber: 1,
        revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
        status: SubmissionScoreRevisionStatus.FINALIZED,
        weightedScore: '75.0000',
        createdById: 'judge_r1',
      },
    });

    // Reject wrong registration (reg2 belongs to sub2, not sub1)
    await assert.rejects(
      () =>
        prisma.competitionResult.create({
          data: {
            competitionId: comp1.id,
            submissionId: sub1.id,
            registrationId: reg2.id,
            lockedVersionId: ver1.id,
            rank: 1,
            aggregatedScore: '87.5000',
            judgeCount: 2,
            publishedById: 'adm_r1',
          },
        }),
      (err) =>
        err?.code === 'P2003' ||
        /exact locked_version_id|FINALIZED score revision|foreign key/i.test(String(err?.message)),
    );

    // Reject wrong lockedVersionId and cross-competition submission
    await assert.rejects(
      () =>
        prisma.competitionResult.create({
          data: {
            competitionId: comp1.id,
            submissionId: sub1.id,
            registrationId: reg1.id,
            lockedVersionId: ver2.id,
            rank: 1,
            aggregatedScore: '87.5000',
            judgeCount: 2,
            publishedById: 'adm_r1',
          },
        }),
      (err) => err?.code === 'P2003' || /locked_version_id|foreign key/i.test(String(err?.message)),
    );
    await assert.rejects(
      () =>
        prisma.competitionResult.create({
          data: {
            competitionId: comp1.id,
            submissionId: subComp2.id,
            registrationId: regComp2.id,
            lockedVersionId: verComp2.id,
            rank: 1,
            aggregatedScore: '87.5000',
            judgeCount: 2,
            publishedById: 'adm_r1',
          },
        }),
      (err) =>
        err?.code === 'P2003' ||
        /exact locked_version_id|FINALIZED score revision|foreign key/i.test(String(err?.message)),
    );

    // Reject invalid rank, judgeCount, and aggregatedScore bounds
    for (const badData of [
      {
        rank: 0,
        aggregatedScore: '87.5000',
        judgeCount: 2,
        pattern: /competition_results_rank_chk/i,
      },
      {
        rank: 1,
        aggregatedScore: '87.5000',
        judgeCount: 1,
        pattern: /competition_results_judge_count_chk/i,
      },
      {
        rank: 1,
        aggregatedScore: '-0.0001',
        judgeCount: 2,
        pattern: /competition_results_aggregated_score_chk/i,
      },
      {
        rank: 1,
        aggregatedScore: '100.0001',
        judgeCount: 2,
        pattern: /competition_results_aggregated_score_chk/i,
      },
    ]) {
      await assert.rejects(
        () =>
          prisma.competitionResult.create({
            data: {
              competitionId: comp1.id,
              submissionId: sub1.id,
              registrationId: reg1.id,
              lockedVersionId: ver1.id,
              rank: badData.rank,
              aggregatedScore: badData.aggregatedScore,
              judgeCount: badData.judgeCount,
              publishedById: 'adm_r1',
            },
          }),
        badData.pattern,
      );
    }

    // Valid result insertion
    const result1 = await prisma.competitionResult.create({
      data: {
        id: 'res_r1',
        competitionId: comp1.id,
        submissionId: sub1.id,
        registrationId: reg1.id,
        lockedVersionId: ver1.id,
        rank: 1,
        aggregatedScore: '87.5000',
        judgeCount: 2,
        awardTitle: 'First Place',
        publishedById: 'adm_r1',
      },
    });
    assert.equal(result1.rank, 1);

    // Source revision integrity: reject SUPERSEDED, mismatched weightedScore, cross-submission, cross-competition
    await assert.rejects(
      () =>
        prisma.competitionResultSourceRevision.create({
          data: {
            resultId: result1.id,
            competitionId: comp1.id,
            submissionId: sub1.id,
            submissionScoreId: score1.id,
            revisionId: rev1Superseded.id,
            weightedScore: '80.0000',
          },
        }),
      /FINALIZED/i,
    );
    await assert.rejects(
      () =>
        prisma.competitionResultSourceRevision.create({
          data: {
            resultId: result1.id,
            competitionId: comp1.id,
            submissionId: sub1.id,
            submissionScoreId: score1.id,
            revisionId: rev1Final.id,
            weightedScore: '84.0000',
          },
        }),
      /must match revision weighted_score/i,
    );
    await assert.rejects(
      () =>
        prisma.competitionResultSourceRevision.create({
          data: {
            resultId: result1.id,
            competitionId: comp1.id,
            submissionId: sub1.id,
            submissionScoreId: scoreSub2.id,
            revisionId: revSub2.id,
            weightedScore: '70.0000',
          },
        }),
      (err) =>
        err?.code === 'P2003' ||
        /exact locked_version_id|FINALIZED score revision|foreign key/i.test(String(err?.message)),
    );
    await assert.rejects(
      () =>
        prisma.competitionResultSourceRevision.create({
          data: {
            resultId: result1.id,
            competitionId: comp1.id,
            submissionId: sub1.id,
            submissionScoreId: scoreComp2.id,
            revisionId: revComp2.id,
            weightedScore: '75.0000',
          },
        }),
      (err) =>
        err?.code === 'P2003' ||
        /exact locked_version_id|FINALIZED score revision|foreign key/i.test(String(err?.message)),
    );

    // Valid source revision insertions
    const src1 = await prisma.competitionResultSourceRevision.create({
      data: {
        id: 'src_r1',
        resultId: result1.id,
        competitionId: comp1.id,
        submissionId: sub1.id,
        submissionScoreId: score1.id,
        revisionId: rev1Final.id,
        weightedScore: '85.0000',
      },
    });
    const src2 = await prisma.competitionResultSourceRevision.create({
      data: {
        id: 'src_r2',
        resultId: result1.id,
        competitionId: comp1.id,
        submissionId: sub1.id,
        submissionScoreId: score2.id,
        revisionId: rev2Final.id,
        weightedScore: '90.0000',
      },
    });
    assert.equal(src1.revisionId, rev1Final.id);
    assert.equal(src2.revisionId, rev2Final.id);

    // Immutability: updates & deletes rejected on both tables, including manual publishedById nulling while user exists
    await assert.rejects(
      () =>
        prisma.competitionResult.update({
          where: { id: result1.id },
          data: { rank: 2 },
        }),
      /immutable/i,
    );
    await assert.rejects(
      () =>
        prisma.competitionResult.update({
          where: { id: result1.id },
          data: { publishedById: null },
        }),
      /immutable/i,
    );
    await assert.rejects(
      () => prisma.competitionResult.delete({ where: { id: result1.id } }),
      /immutable/i,
    );
    await assert.rejects(
      () =>
        prisma.competitionResultSourceRevision.update({
          where: { id: src1.id },
          data: { weightedScore: '99.0000' },
        }),
      /immutable/i,
    );
    await assert.rejects(
      () => prisma.competitionResultSourceRevision.delete({ where: { id: src1.id } }),
      /immutable/i,
    );

    // Concurrent publication transition (PUBLISHED -> COMPLETED) vs late result insert
    let releaseCompLock;
    const lockHeld = new Promise((resolve) => {
      releaseCompLock = resolve;
    });
    let compLockAcquired;
    const waitCompLock = new Promise((resolve) => {
      compLockAcquired = resolve;
    });

    const publishTx = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM competitions WHERE id = ${comp1.id} FOR UPDATE`;
      compLockAcquired();
      await lockHeld;
      await tx.competition.update({
        where: { id: comp1.id },
        data: { status: CompetitionStatus.COMPLETED },
      });
    });

    await waitCompLock;
    const lateInsertPromise = prisma.competitionResult.create({
      data: {
        competitionId: comp1.id,
        submissionId: sub2.id,
        registrationId: reg2.id,
        lockedVersionId: ver2.id,
        rank: 2,
        aggregatedScore: '70.0000',
        judgeCount: 2,
        publishedById: 'adm_r1',
      },
    });
    releaseCompLock();

    await publishTx;
    await assert.rejects(
      () => lateInsertPromise,
      /only be inserted while competition comp_r1 is PUBLISHED \(got COMPLETED\)/i,
    );

    // Publisher user deletion succeeds via ON DELETE SET NULL without breaking immutability
    const tempPublisher = await prisma.user.create({
      data: {
        id: 'adm_temp_pub',
        fullName: 'Temp Publisher',
        email: 'adm-temp-pub@example.test',
        passwordHash: 'hash',
        role: UserRole.ADMIN,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });
    const resultComp2 = await prisma.competitionResult.create({
      data: {
        id: 'res_r_c2',
        competitionId: comp2.id,
        submissionId: subComp2.id,
        registrationId: regComp2.id,
        lockedVersionId: verComp2.id,
        rank: 1,
        aggregatedScore: '75.0000',
        judgeCount: 2,
        publishedById: tempPublisher.id,
      },
    });
    await prisma.user.delete({ where: { id: tempPublisher.id } });
    const afterUserDelete = await prisma.competitionResult.findUniqueOrThrow({
      where: { id: resultComp2.id },
    });
    assert.equal(afterUserDelete.publishedById, null);
  } finally {
    await cleanup();
  }
});
