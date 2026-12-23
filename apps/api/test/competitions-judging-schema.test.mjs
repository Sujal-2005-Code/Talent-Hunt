import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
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

  const dbName = `talent_hunt_test_617f2_${crypto.randomBytes(4).toString('hex')}`;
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

test('Judging database foundation enforces models, composite FKs, rubric totals, revision chains, and immutability (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();
  try {
    // Verify migration applied cleanly
    const migrations = await prisma.$queryRaw`
      SELECT migration_name, finished_at
      FROM "_prisma_migrations"
      WHERE migration_name = '20261223122355_add_judging_database_foundation'
    `;
    assert.equal(migrations.length, 1);
    assert.ok(migrations[0].finished_at instanceof Date);

    await prisma.user.createMany({
      data: [
        {
          id: 'adm_j1',
          fullName: 'Judging Admin',
          email: 'adm-j1@example.test',
          passwordHash: 'hash',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_j1',
          fullName: 'Judging Talent 1',
          email: 'tal-j1@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_j2',
          fullName: 'Judging Talent 2',
          email: 'tal-j2@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_u1',
          fullName: 'Judge One',
          email: 'judge-u1@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_u2',
          fullName: 'Judge Two',
          email: 'judge-u2@example.test',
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
        id: 'comp_j1',
        slug: 'judging-comp-1',
        title: 'Judging Comp 1',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_j1',
        registrationStart: new Date(now - 10 * day),
        registrationEnd: new Date(now - 5 * day),
        competitionStart: new Date(now - 4 * day),
        submissionEnd: new Date(now - 2 * day),
        judgingStart: new Date(now - 1 * day),
        judgingEnd: new Date(now + 2 * day),
        competitionEnd: new Date(now + 3 * day),
      },
    });
    const comp2 = await prisma.competition.create({
      data: {
        id: 'comp_j2',
        slug: 'judging-comp-2',
        title: 'Judging Comp 2',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_j1',
        registrationStart: new Date(now - 10 * day),
        registrationEnd: new Date(now - 5 * day),
        competitionStart: new Date(now - 4 * day),
        submissionEnd: new Date(now - 2 * day),
        judgingStart: new Date(now - 1 * day),
        judgingEnd: new Date(now + 2 * day),
        competitionEnd: new Date(now + 3 * day),
      },
    });

    await prisma.competitionRegistration.createMany({
      data: [
        {
          id: 'reg_j1',
          competitionId: comp1.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: 'tal_j1',
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        {
          id: 'reg_j2',
          competitionId: comp2.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: 'tal_j2',
          status: CompetitionRegistrationStatus.REGISTERED,
        },
      ],
    });

    const sub1 = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_j1',
        competitionId: comp1.id,
        registrationId: 'reg_j1',
        createdById: 'tal_j1',
        submittedById: 'tal_j1',
        submittedAt: new Date(now - 3 * day),
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Entry 1',
        summary: 'Summary 1',
        currentVersion: 1,
      },
    });
    const sub2 = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_j2',
        competitionId: comp2.id,
        registrationId: 'reg_j2',
        createdById: 'tal_j2',
        submittedById: 'tal_j2',
        submittedAt: new Date(now - 3 * day),
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Entry 2',
        summary: 'Summary 2',
        currentVersion: 1,
      },
    });

    const ver1 = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_j1',
        submissionId: sub1.id,
        versionNumber: 1,
        title: 'Entry 1',
        summary: 'Summary 1',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'tal_j1',
        submittedAt: new Date(now - 3 * day),
      },
    });
    const ver2 = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_j2',
        submissionId: sub2.id,
        versionNumber: 1,
        title: 'Entry 2',
        summary: 'Summary 2',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'tal_j2',
        submittedAt: new Date(now - 3 * day),
      },
    });

    await prisma.competitionSubmission.update({
      where: { id: sub1.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: new Date(now - day),
        lockedVersionId: ver1.id,
        lockedById: 'adm_j1',
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: sub2.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: new Date(now - day),
        lockedVersionId: ver2.id,
        lockedById: 'adm_j1',
      },
    });

    // 1 & 2. CompetitionJudge & duplicate membership rejection
    const cj1 = await prisma.competitionJudge.create({
      data: {
        id: 'cj_1',
        competitionId: comp1.id,
        userId: 'judge_u1',
        assignedById: 'adm_j1',
      },
    });
    const cj2 = await prisma.competitionJudge.create({
      data: {
        id: 'cj_2',
        competitionId: comp2.id,
        userId: 'judge_u2',
        assignedById: 'adm_j1',
      },
    });
    await assert.rejects(
      () =>
        prisma.competitionJudge.create({
          data: {
            competitionId: comp1.id,
            userId: 'judge_u1',
            assignedById: 'adm_j1',
          },
        }),
      (err) =>
        err?.code === 'P2002' ||
        /Initial JUDGE_FINALIZATION revision already exists/i.test(String(err?.message)),
    );

    // 7. Invalid criterion maxScore and weightBps rejection
    await assert.rejects(
      () =>
        prisma.evaluationCriterion.create({
          data: {
            competitionId: comp1.id,
            name: 'Bad Max',
            maxScore: 0,
            weightBps: 10000,
          },
        }),
      /evaluation_criteria_max_score_chk/i,
    );
    await assert.rejects(
      () =>
        prisma.evaluationCriterion.create({
          data: {
            competitionId: comp1.id,
            name: 'Bad Weight',
            maxScore: 10,
            weightBps: 10001,
          },
        }),
      /evaluation_criteria_weight_bps_chk/i,
    );

    // 8a. Judge assignment blocked before 10,000 bps active rubric exists
    await assert.rejects(
      () =>
        prisma.submissionJudgeAssignment.create({
          data: {
            competitionId: comp1.id,
            submissionId: sub1.id,
            competitionJudgeId: cj1.id,
            assignedById: 'adm_j1',
          },
        }),
      /10000 basis points/i,
    );

    // 8b. Iterative pre-assignment rubric configuration is allowed before first judge assignment
    const crit1 = await prisma.evaluationCriterion.create({
      data: {
        id: 'crit_1',
        competitionId: comp1.id,
        name: 'Technique',
        maxScore: 10,
        weightBps: 6000,
        sortOrder: 0,
      },
    });
    // Assigning a judge while active rubric totals 6000 != 10000 is rejected
    await assert.rejects(
      () =>
        prisma.submissionJudgeAssignment.create({
          data: {
            competitionId: comp1.id,
            submissionId: sub1.id,
            competitionJudgeId: cj1.id,
            assignedById: 'adm_j1',
          },
        }),
      /10000 basis points/i,
    );

    const crit2 = await prisma.evaluationCriterion.create({
      data: {
        id: 'crit_2',
        competitionId: comp1.id,
        name: 'Originality',
        maxScore: 20,
        weightBps: 4000,
        sortOrder: 1,
      },
    });
    const critComp2 = await prisma.evaluationCriterion.create({
      data: {
        id: 'crit_comp2',
        competitionId: comp2.id,
        name: 'Overall',
        maxScore: 10,
        weightBps: 10000,
        sortOrder: 0,
      },
    });
    const cj1b = await prisma.competitionJudge.create({
      data: {
        id: 'cj_1b',
        competitionId: comp1.id,
        userId: 'judge_u2',
        assignedById: 'adm_j1',
      },
    });

    // 3, 4, 5. Assignments: cross-competition rejected, duplicate active rejected, historical REMOVED preserved
    await assert.rejects(
      () =>
        prisma.submissionJudgeAssignment.create({
          data: {
            competitionId: comp1.id,
            submissionId: sub2.id,
            competitionJudgeId: cj1.id,
            assignedById: 'adm_j1',
          },
        }),
      (err) => err?.code === 'P2003' || /max_score|foreign key/i.test(String(err?.message)),
    );
    await assert.rejects(
      () =>
        prisma.submissionJudgeAssignment.create({
          data: {
            competitionId: comp1.id,
            submissionId: sub1.id,
            competitionJudgeId: cj2.id,
            assignedById: 'adm_j1',
          },
        }),
      (err) => err?.code === 'P2003' || /max_score|foreign key/i.test(String(err?.message)),
    );

    const removedAssign = await prisma.submissionJudgeAssignment.create({
      data: {
        id: 'assign_removed',
        competitionId: comp1.id,
        submissionId: sub1.id,
        competitionJudgeId: cj1.id,
        status: SubmissionJudgeAssignmentStatus.REMOVED,
        assignedById: 'adm_j1',
        removedAt: new Date(),
        removedById: 'adm_j1',
        removedReason: 'Replaced during setup',
      },
    });
    assert.equal(removedAssign.status, SubmissionJudgeAssignmentStatus.REMOVED);

    // Permanent uniqueness: same judge cannot be re-assigned to same submission even after REMOVED
    await assert.rejects(
      () =>
        prisma.submissionJudgeAssignment.create({
          data: {
            competitionId: comp1.id,
            submissionId: sub1.id,
            competitionJudgeId: cj1.id,
            status: SubmissionJudgeAssignmentStatus.ASSIGNED,
            assignedById: 'adm_j1',
          },
        }),
      (err) =>
        err?.code === 'P2002' ||
        /Initial JUDGE_FINALIZATION revision already exists/i.test(String(err?.message)),
    );

    // Ordinary rubric edits are frozen after first assignment
    await assert.rejects(
      () =>
        prisma.evaluationCriterion.update({
          where: { id: crit1.id },
          data: { weightBps: 5000 },
        }),
      /frozen after the first judge assignment/i,
    );

    const activeAssign = await prisma.submissionJudgeAssignment.create({
      data: {
        id: 'assign_active',
        competitionId: comp1.id,
        submissionId: sub1.id,
        competitionJudgeId: cj1b.id,
        status: SubmissionJudgeAssignmentStatus.ASSIGNED,
        assignedById: 'adm_j1',
      },
    });

    // Conflict declaration on active assignment
    const conflict = await prisma.judgeConflictDeclaration.create({
      data: {
        id: 'conflict_1',
        competitionId: comp1.id,
        submissionId: sub1.id,
        assignmentId: activeAssign.id,
        judgeId: cj1b.id,
        reason: 'Knows participant personally',
        status: JudgeConflictDeclarationStatus.CLEARED,
        reviewedById: 'adm_j1',
        resolutionNote: 'No direct conflict found',
        reviewedAt: new Date(),
      },
    });
    assert.equal(conflict.status, JudgeConflictDeclarationStatus.CLEARED);

    // Score & assignment judge identity: mismatched judgeId rejected by composite FK
    await assert.rejects(
      () =>
        prisma.submissionScore.create({
          data: {
            competitionId: comp1.id,
            submissionId: sub1.id,
            lockedVersionId: ver1.id,
            assignmentId: activeAssign.id,
            judgeId: cj1.id,
          },
        }),
      (err) => err?.code === 'P2003',
    );

    // 6. Cross-submission lockedVersionId rejected on SubmissionScore
    await assert.rejects(
      () =>
        prisma.submissionScore.create({
          data: {
            competitionId: comp1.id,
            submissionId: sub1.id,
            lockedVersionId: ver2.id,
            assignmentId: activeAssign.id,
            judgeId: cj1b.id,
          },
        }),
      (err) => err?.code === 'P2003' || /locked_version_id/i.test(String(err?.message)),
    );

    const score = await prisma.submissionScore.create({
      data: {
        id: 'score_1',
        competitionId: comp1.id,
        submissionId: sub1.id,
        lockedVersionId: ver1.id,
        assignmentId: activeAssign.id,
        judgeId: cj1b.id,
      },
    });

    // Initial SUPERSEDED revision insertion is rejected
    await assert.rejects(
      () =>
        prisma.submissionScoreRevision.create({
          data: {
            submissionScoreId: score.id,
            competitionId: comp1.id,
            revisionNumber: 1,
            revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
            status: SubmissionScoreRevisionStatus.SUPERSEDED,
            weightedScore: '80.0000',
            createdById: 'judge_u1',
          },
        }),
      /must be inserted with FINALIZED status/i,
    );

    // 10, 11, 12, 13. Score revisions & criterion scores
    const rev1 = await prisma.submissionScoreRevision.create({
      data: {
        id: 'rev_1',
        submissionScoreId: score.id,
        competitionId: comp1.id,
        revisionNumber: 1,
        revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
        status: SubmissionScoreRevisionStatus.FINALIZED,
        weightedScore: '80.0000',
        overallComment: 'Strong work',
        createdById: 'judge_u1',
      },
    });

    // Duplicate revisionNumber rejected
    await assert.rejects(
      () =>
        prisma.submissionScoreRevision.create({
          data: {
            submissionScoreId: score.id,
            competitionId: comp1.id,
            revisionNumber: 1,
            revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
            status: SubmissionScoreRevisionStatus.FINALIZED,
            weightedScore: '85.0000',
            createdById: 'judge_u1',
          },
        }),
      (err) =>
        err?.code === 'P2002' ||
        /Initial JUDGE_FINALIZATION revision already exists/i.test(String(err?.message)),
    );

    // 9. Criterion score bounds, snapshot validation & cross-competition criterion rejection
    await assert.rejects(
      () =>
        prisma.submissionCriterionScore.create({
          data: {
            revisionId: rev1.id,
            competitionId: comp1.id,
            criterionId: crit1.id,
            criterionName: crit1.name,
            criterionMaxScore: crit1.maxScore,
            criterionWeightBps: crit1.weightBps,
            rawScore: '-1.00',
          },
        }),
      /submission_criterion_scores_raw_score_nonneg_chk/i,
    );
    await assert.rejects(
      () =>
        prisma.submissionCriterionScore.create({
          data: {
            revisionId: rev1.id,
            competitionId: comp1.id,
            criterionId: crit1.id,
            criterionName: crit1.name,
            criterionMaxScore: crit1.maxScore,
            criterionWeightBps: crit1.weightBps,
            rawScore: '10.50',
          },
        }),
      /submission_criterion_scores_raw_le_snapshot_max_chk|exceeds evaluation criterion max_score/i,
    );
    await assert.rejects(
      () =>
        prisma.submissionCriterionScore.create({
          data: {
            revisionId: rev1.id,
            competitionId: comp1.id,
            criterionId: crit1.id,
            criterionName: 'Wrong Name',
            criterionMaxScore: crit1.maxScore,
            criterionWeightBps: crit1.weightBps,
            rawScore: '8.00',
          },
        }),
      /snapshot fields must match/i,
    );
    await assert.rejects(
      () =>
        prisma.submissionCriterionScore.create({
          data: {
            revisionId: rev1.id,
            competitionId: comp1.id,
            criterionId: critComp2.id,
            criterionName: critComp2.name,
            criterionMaxScore: critComp2.maxScore,
            criterionWeightBps: critComp2.weightBps,
            rawScore: '8.00',
          },
        }),
      (err) =>
        err?.code === 'P2003' ||
        /not found for competition|foreign key/i.test(String(err?.message)),
    );

    const cs1 = await prisma.submissionCriterionScore.create({
      data: {
        id: 'cs_1',
        revisionId: rev1.id,
        competitionId: comp1.id,
        criterionId: crit1.id,
        criterionName: crit1.name,
        criterionMaxScore: crit1.maxScore,
        criterionWeightBps: crit1.weightBps,
        rawScore: '8.00',
        comment: 'Clean technique',
      },
    });
    await prisma.submissionCriterionScore.create({
      data: {
        id: 'cs_2',
        revisionId: rev1.id,
        competitionId: comp1.id,
        criterionId: crit2.id,
        criterionName: crit2.name,
        criterionMaxScore: crit2.maxScore,
        criterionWeightBps: crit2.weightBps,
        rawScore: '16.00',
      },
    });

    // 10 & 11. Immutability triggers on revisions and criterion scores
    await assert.rejects(
      () =>
        prisma.submissionScoreRevision.update({
          where: { id: rev1.id },
          data: { weightedScore: '99.0000' },
        }),
      /immutable/i,
    );
    await assert.rejects(
      () => prisma.submissionScoreRevision.delete({ where: { id: rev1.id } }),
      /immutable|restrict|P2003/i,
    );
    await assert.rejects(
      () =>
        prisma.submissionCriterionScore.update({
          where: { id: cs1.id },
          data: { rawScore: '9.00' },
        }),
      /immutable/i,
    );
    await assert.rejects(
      () => prisma.submissionCriterionScore.delete({ where: { id: cs1.id } }),
      /immutable/i,
    );

    // 12. Revision chain rejects non-superseded predecessor or skipped revision number
    await assert.rejects(
      () =>
        prisma.submissionScoreRevision.create({
          data: {
            submissionScoreId: score.id,
            competitionId: comp1.id,
            revisionNumber: 2,
            revisionType: SubmissionScoreRevisionType.ADMIN_CORRECTION,
            status: SubmissionScoreRevisionStatus.FINALIZED,
            previousRevisionId: rev1.id,
            weightedScore: '84.0000',
            correctionReason: 'Not superseded yet',
            createdById: 'adm_j1',
          },
        }),
      /must be SUPERSEDED/i,
    );

    const rev2 = await prisma.$transaction(async (tx) => {
      await tx.submissionScoreRevision.update({
        where: { id: rev1.id },
        data: { status: SubmissionScoreRevisionStatus.SUPERSEDED },
      });
      const created = await tx.submissionScoreRevision.create({
        data: {
          id: 'rev_2',
          submissionScoreId: score.id,
          competitionId: comp1.id,
          revisionNumber: 2,
          revisionType: SubmissionScoreRevisionType.ADMIN_CORRECTION,
          status: SubmissionScoreRevisionStatus.FINALIZED,
          previousRevisionId: rev1.id,
          weightedScore: '84.0000',
          overallComment: 'Admin calibrated score',
          correctionReason: 'Arithmetic verification adjustment',
          createdById: 'adm_j1',
        },
      });
      await tx.submissionCriterionScore.createMany({
        data: [
          {
            revisionId: created.id,
            competitionId: comp1.id,
            criterionId: crit1.id,
            criterionName: crit1.name,
            criterionMaxScore: crit1.maxScore,
            criterionWeightBps: crit1.weightBps,
            rawScore: '8.50',
          },
          {
            revisionId: created.id,
            competitionId: comp1.id,
            criterionId: crit2.id,
            criterionName: crit2.name,
            criterionMaxScore: crit2.maxScore,
            criterionWeightBps: crit2.weightBps,
            rawScore: '16.50',
          },
        ],
      });
      return created;
    });
    assert.equal(rev2.previousRevisionId, rev1.id);
    assert.equal(rev2.status, SubmissionScoreRevisionStatus.FINALIZED);

    // SUPERSEDED -> FINALIZED status transition is rejected
    await assert.rejects(
      () =>
        prisma.submissionScoreRevision.update({
          where: { id: rev1.id },
          data: { status: SubmissionScoreRevisionStatus.FINALIZED },
        }),
      /only FINALIZED -> SUPERSEDED status transition is permitted/i,
    );

    // Correction SUPERSEDED revision insertion is rejected
    await assert.rejects(
      () =>
        prisma.$transaction(async (tx) => {
          await tx.submissionScoreRevision.update({
            where: { id: rev2.id },
            data: { status: SubmissionScoreRevisionStatus.SUPERSEDED },
          });
          await tx.submissionScoreRevision.create({
            data: {
              submissionScoreId: score.id,
              competitionId: comp1.id,
              revisionNumber: 3,
              revisionType: SubmissionScoreRevisionType.ADMIN_CORRECTION,
              status: SubmissionScoreRevisionStatus.SUPERSEDED,
              previousRevisionId: rev2.id,
              weightedScore: '85.0000',
              correctionReason: 'Direct superseded correction',
              createdById: 'adm_j1',
            },
          });
        }),
      /must be inserted with FINALIZED status/i,
    );

    // Skipping revision number rejected, and failed correction leaves rev2 FINALIZED
    await assert.rejects(
      () =>
        prisma.$transaction(async (tx) => {
          await tx.submissionScoreRevision.update({
            where: { id: rev2.id },
            data: { status: SubmissionScoreRevisionStatus.SUPERSEDED },
          });
          await tx.submissionScoreRevision.create({
            data: {
              submissionScoreId: score.id,
              competitionId: comp1.id,
              revisionNumber: 4,
              revisionType: SubmissionScoreRevisionType.ADMIN_CORRECTION,
              status: SubmissionScoreRevisionStatus.FINALIZED,
              previousRevisionId: rev2.id,
              weightedScore: '85.0000',
              correctionReason: 'Skipped rev 3',
              createdById: 'adm_j1',
            },
          });
        }),
      /must equal previous revision_number/i,
    );
    const rev2AfterFailedCorrection = await prisma.submissionScoreRevision.findUniqueOrThrow({
      where: { id: rev2.id },
    });
    assert.equal(rev2AfterFailedCorrection.status, SubmissionScoreRevisionStatus.FINALIZED);

    // 14. JudgingAuditLog append-only immutability & Restrict competition deletion
    const audit = await prisma.judgingAuditLog.create({
      data: {
        id: 'jaudit_1',
        competitionId: comp1.id,
        submissionId: sub1.id,
        assignmentId: activeAssign.id,
        submissionScoreId: score.id,
        actorUserId: 'adm_j1',
        action: JudgingAuditAction.SCORE_CORRECTED,
        reason: 'Arithmetic verification adjustment',
        metadata: { previousRevisionId: rev1.id, newRevisionId: rev2.id },
      },
    });
    await assert.rejects(
      () =>
        prisma.judgingAuditLog.update({
          where: { id: audit.id },
          data: { reason: 'Tampered' },
        }),
      /append-only/i,
    );
    await assert.rejects(
      () => prisma.judgingAuditLog.delete({ where: { id: audit.id } }),
      /append-only/i,
    );
    const compAuditOnly = await prisma.competition.create({
      data: {
        id: 'comp_audit_only',
        slug: 'judging-audit-only',
        title: 'Audit Only Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_j1',
        registrationStart: new Date(now - 10 * day),
        registrationEnd: new Date(now - 5 * day),
        competitionStart: new Date(now - 4 * day),
        submissionEnd: new Date(now - 2 * day),
        judgingStart: new Date(now - 1 * day),
        judgingEnd: new Date(now + 2 * day),
        competitionEnd: new Date(now + 3 * day),
      },
    });
    await prisma.judgingAuditLog.create({
      data: {
        competitionId: compAuditOnly.id,
        actorUserId: 'adm_j1',
        action: JudgingAuditAction.JUDGE_ADDED,
        reason: 'Audit retention test',
      },
    });
    await assert.rejects(
      () => prisma.competition.delete({ where: { id: compAuditOnly.id } }),
      /judging_audit_logs_competition_id_fkey|23001|RESTRICT/i,
    );
  } finally {
    await cleanup();
  }
});
