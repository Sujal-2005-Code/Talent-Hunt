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

  const dbName = `talent_hunt_test_617f4c2b_${crypto.randomBytes(4).toString('hex')}`;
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

test('ADMIN_CORRECTION validates historical criterion snapshots while preserving JUDGE_FINALIZATION and immutability', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();
  try {
    // Verify migration applied cleanly
    const migrations = await prisma.$queryRaw`
      SELECT migration_name, finished_at
      FROM "_prisma_migrations"
      WHERE migration_name IN (
        '20261223164500_refine_admin_correction_criterion_snapshot_trigger',
        '20261223164700_preserve_criterion_raw_score_nonneg_check',
        '20261223171000_enforce_admin_correction_complete_snapshot'
      )
      ORDER BY migration_name ASC
    `;
    assert.equal(migrations.length, 3);
    for (const row of migrations) {
      assert.ok(row.finished_at instanceof Date);
    }

    await prisma.user.createMany({
      data: [
        {
          id: 'adm_c1',
          fullName: 'Admin One',
          email: 'adm-c1@example.test',
          passwordHash: 'hash',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_c1',
          fullName: 'Talent One',
          email: 'tal-c1@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_c1',
          fullName: 'Judge One',
          email: 'judge-c1@example.test',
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
        id: 'comp_c1',
        slug: 'corr-trig-comp-1',
        title: 'Correction Trigger Comp 1',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_c1',
        registrationStart: new Date(now - 5 * day),
        registrationEnd: new Date(now - 3 * day),
        competitionStart: new Date(now - 4 * day),
        submissionEnd: new Date(now - 2 * day),
        judgingStart: new Date(now - day),
        judgingEnd: new Date(now + day),
        competitionEnd: new Date(now + 2 * day),
      },
    });
    const comp2 = await prisma.competition.create({
      data: {
        id: 'comp_c2',
        slug: 'corr-trig-comp-2',
        title: 'Correction Trigger Comp 2',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_c1',
        registrationStart: new Date(now - 5 * day),
        registrationEnd: new Date(now - 3 * day),
        competitionStart: new Date(now - 4 * day),
        submissionEnd: new Date(now - 2 * day),
        judgingStart: new Date(now - day),
        judgingEnd: new Date(now + day),
        competitionEnd: new Date(now + 2 * day),
      },
    });

    const reg1 = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_c1',
        competitionId: comp1.id,
        userId: 'tal_c1',
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const sub1 = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_c1',
        competitionId: comp1.id,
        registrationId: reg1.id,
        createdById: 'tal_c1',
        submittedById: 'tal_c1',
        title: 'Entry 1',
        summary: 'Summary',
        status: CompetitionSubmissionStatus.SUBMITTED,
        currentVersion: 1,
        submittedAt: new Date(now - 2 * day),
      },
    });
    const ver1 = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_c1',
        submissionId: sub1.id,
        versionNumber: 1,
        title: 'Entry 1',
        summary: 'Summary',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'tal_c1',
        submittedAt: new Date(now - 2 * day),
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: sub1.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: new Date(now - day),
        lockedVersionId: ver1.id,
      },
    });

    const critA1 = await prisma.evaluationCriterion.create({
      data: {
        id: 'crit_a1',
        competitionId: comp1.id,
        name: 'Technique A',
        maxScore: 10,
        weightBps: 6000,
        sortOrder: 0,
      },
    });
    const critA2 = await prisma.evaluationCriterion.create({
      data: {
        id: 'crit_a2',
        competitionId: comp1.id,
        name: 'Originality A',
        maxScore: 20,
        weightBps: 4000,
        sortOrder: 1,
      },
    });
    const critForeign = await prisma.evaluationCriterion.create({
      data: {
        id: 'crit_foreign',
        competitionId: comp2.id,
        name: 'Foreign',
        maxScore: 10,
        weightBps: 10000,
        sortOrder: 0,
      },
    });

    const cj1 = await prisma.competitionJudge.create({
      data: {
        id: 'cj_c1',
        competitionId: comp1.id,
        userId: 'judge_c1',
        assignedById: 'adm_c1',
      },
    });
    const assign1 = await prisma.submissionJudgeAssignment.create({
      data: {
        id: 'assign_c1',
        competitionId: comp1.id,
        submissionId: sub1.id,
        competitionJudgeId: cj1.id,
        status: SubmissionJudgeAssignmentStatus.COMPLETED,
        assignedById: 'adm_c1',
      },
    });
    const score1 = await prisma.submissionScore.create({
      data: {
        id: 'score_c1',
        assignmentId: assign1.id,
        competitionId: comp1.id,
        submissionId: sub1.id,
        judgeId: cj1.id,
        lockedVersionId: ver1.id,
      },
    });

    // A. JUDGE_FINALIZATION behavior remains valid
    const rev1 = await prisma.submissionScoreRevision.create({
      data: {
        id: 'rev_c1',
        submissionScoreId: score1.id,
        competitionId: comp1.id,
        revisionNumber: 1,
        revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
        status: SubmissionScoreRevisionStatus.FINALIZED,
        weightedScore: '80.0000',
        createdById: 'judge_c1',
      },
    });

    await assert.rejects(
      () =>
        prisma.submissionCriterionScore.create({
          data: {
            revisionId: rev1.id,
            competitionId: comp1.id,
            criterionId: critA1.id,
            criterionName: 'Wrong Name',
            criterionMaxScore: 10,
            criterionWeightBps: 6000,
            rawScore: '8.00',
          },
        }),
      /must match evaluation_criteria/i,
    );
    await assert.rejects(
      () =>
        prisma.submissionCriterionScore.create({
          data: {
            revisionId: rev1.id,
            competitionId: comp1.id,
            criterionId: critA1.id,
            criterionName: 'Technique A',
            criterionMaxScore: 10,
            criterionWeightBps: 6000,
            rawScore: '10.01',
          },
        }),
      /exceeds evaluation criterion max_score|raw_le_snapshot_max_chk/i,
    );

    const scs1 = await prisma.submissionCriterionScore.create({
      data: {
        id: 'scs_c1',
        revisionId: rev1.id,
        competitionId: comp1.id,
        criterionId: critA1.id,
        criterionName: 'Technique A',
        criterionMaxScore: 10,
        criterionWeightBps: 6000,
        rawScore: '8.00',
      },
    });
    await prisma.submissionCriterionScore.create({
      data: {
        id: 'scs_c2',
        revisionId: rev1.id,
        competitionId: comp1.id,
        criterionId: critA2.id,
        criterionName: 'Originality A',
        criterionMaxScore: 20,
        criterionWeightBps: 4000,
        rawScore: '16.00',
      },
    });

    // B & C. Emergency rubric override: change live rubric from snapshot A to snapshot B
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('talent_hunt.allow_rubric_override', 'true', true)`;
      await tx.evaluationCriterion.update({
        where: { id: critA1.id },
        data: { name: 'Technique B', maxScore: 25, weightBps: 5000 },
      });
      await tx.evaluationCriterion.update({
        where: { id: critA2.id },
        data: { weightBps: 5000 },
      });
      await tx.evaluationCriterion.create({
        data: {
          id: 'crit_new_b',
          competitionId: comp1.id,
          name: 'New Criterion B',
          maxScore: 10,
          weightBps: 1,
          sortOrder: 2,
        },
      });
    });

    // Prepare rev2 (ADMIN_CORRECTION) with complete historical snapshot A inside a single transaction
    // while changing raw scores after live rubric override to B
    const rev2 = await prisma.$transaction(async (tx) => {
      await tx.submissionScoreRevision.update({
        where: { id: rev1.id },
        data: { status: SubmissionScoreRevisionStatus.SUPERSEDED },
      });
      const created = await tx.submissionScoreRevision.create({
        data: {
          id: 'rev_c2',
          submissionScoreId: score1.id,
          competitionId: comp1.id,
          revisionNumber: 2,
          revisionType: SubmissionScoreRevisionType.ADMIN_CORRECTION,
          status: SubmissionScoreRevisionStatus.FINALIZED,
          previousRevisionId: rev1.id,
          weightedScore: '86.0000',
          correctionReason: 'Calibrate after override',
          createdById: 'adm_c1',
        },
      });
      await tx.submissionCriterionScore.createMany({
        data: [
          {
            id: 'scs_c2_1',
            revisionId: created.id,
            competitionId: comp1.id,
            criterionId: critA1.id,
            criterionName: 'Technique A',
            criterionMaxScore: 10,
            criterionWeightBps: 6000,
            rawScore: '9.00',
          },
          {
            id: 'scs_c2_2',
            revisionId: created.id,
            competitionId: comp1.id,
            criterionId: critA2.id,
            criterionName: 'Originality A',
            criterionMaxScore: 20,
            criterionWeightBps: 4000,
            rawScore: '16.00',
          },
        ],
      });
      return created;
    });
    const rev2CriterionScores = await prisma.submissionCriterionScore.findMany({
      where: { revisionId: rev2.id },
      orderBy: { criterionId: 'asc' },
    });
    assert.equal(rev2CriterionScores.length, 2);
    assert.equal(rev2CriterionScores[0].criterionName, 'Technique A');
    assert.equal(rev2CriterionScores[0].criterionMaxScore, 10);
    assert.equal(rev2CriterionScores[0].criterionWeightBps, 6000);
    assert.equal(rev2CriterionScores[1].criterionWeightBps, 4000);

    // Incomplete snapshot (zero criterion rows) must succeed inside tx body and fail at COMMIT
    let zeroRowBodyCompleted = false;
    await assert.rejects(
      () =>
        prisma.$transaction(async (tx) => {
          await tx.submissionScoreRevision.update({
            where: { id: rev2.id },
            data: { status: SubmissionScoreRevisionStatus.SUPERSEDED },
          });
          await tx.submissionScoreRevision.create({
            data: {
              id: 'rev_c3_empty',
              submissionScoreId: score1.id,
              competitionId: comp1.id,
              revisionNumber: 3,
              revisionType: SubmissionScoreRevisionType.ADMIN_CORRECTION,
              status: SubmissionScoreRevisionStatus.FINALIZED,
              previousRevisionId: rev2.id,
              weightedScore: '86.0000',
              correctionReason: 'Empty snapshot attempt',
              createdById: 'adm_c1',
            },
          });
          zeroRowBodyCompleted = true;
        }),
      /must contain the exact criterion set of previous revision rev_c2/i,
    );
    assert.equal(zeroRowBodyCompleted, true);
    assert.equal(
      (await prisma.submissionScoreRevision.findUniqueOrThrow({ where: { id: rev2.id } })).status,
      SubmissionScoreRevisionStatus.FINALIZED,
    );

    // Incomplete snapshot (subset: 1 of 2 criteria) must succeed inside tx body and fail at COMMIT
    let partialBodyCompleted = false;
    await assert.rejects(
      () =>
        prisma.$transaction(async (tx) => {
          await tx.submissionScoreRevision.update({
            where: { id: rev2.id },
            data: { status: SubmissionScoreRevisionStatus.SUPERSEDED },
          });
          const partialRev = await tx.submissionScoreRevision.create({
            data: {
              id: 'rev_c3_partial',
              submissionScoreId: score1.id,
              competitionId: comp1.id,
              revisionNumber: 3,
              revisionType: SubmissionScoreRevisionType.ADMIN_CORRECTION,
              status: SubmissionScoreRevisionStatus.FINALIZED,
              previousRevisionId: rev2.id,
              weightedScore: '86.0000',
              correctionReason: 'Partial snapshot attempt',
              createdById: 'adm_c1',
            },
          });
          await tx.submissionCriterionScore.create({
            data: {
              revisionId: partialRev.id,
              competitionId: comp1.id,
              criterionId: critA1.id,
              criterionName: 'Technique A',
              criterionMaxScore: 10,
              criterionWeightBps: 6000,
              rawScore: '9.50',
            },
          });
          partialBodyCompleted = true;
        }),
      /must contain the exact criterion set of previous revision rev_c2/i,
    );
    assert.equal(partialBodyCompleted, true);
    assert.equal(
      (await prisma.submissionScoreRevision.findUniqueOrThrow({ where: { id: rev2.id } })).status,
      SubmissionScoreRevisionStatus.FINALIZED,
    );

    // Duplicate criterion in ADMIN_CORRECTION rejected by unique constraint
    await assert.rejects(
      () =>
        prisma.$transaction(async (tx) => {
          await tx.submissionScoreRevision.update({
            where: { id: rev2.id },
            data: { status: SubmissionScoreRevisionStatus.SUPERSEDED },
          });
          const dupRev = await tx.submissionScoreRevision.create({
            data: {
              id: 'rev_c3_dup',
              submissionScoreId: score1.id,
              competitionId: comp1.id,
              revisionNumber: 3,
              revisionType: SubmissionScoreRevisionType.ADMIN_CORRECTION,
              status: SubmissionScoreRevisionStatus.FINALIZED,
              previousRevisionId: rev2.id,
              weightedScore: '86.0000',
              correctionReason: 'Duplicate criterion attempt',
              createdById: 'adm_c1',
            },
          });
          await tx.submissionCriterionScore.create({
            data: {
              revisionId: dupRev.id,
              competitionId: comp1.id,
              criterionId: critA1.id,
              criterionName: 'Technique A',
              criterionMaxScore: 10,
              criterionWeightBps: 6000,
              rawScore: '9.00',
            },
          });
          await tx.submissionCriterionScore.create({
            data: {
              revisionId: dupRev.id,
              competitionId: comp1.id,
              criterionId: critA1.id,
              criterionName: 'Technique A',
              criterionMaxScore: 10,
              criterionWeightBps: 6000,
              rawScore: '9.00',
            },
          });
        }),
      (err) => err?.code === 'P2002' || /unique constraint/i.test(String(err?.message)),
    );

    // Negative rawScore rejected by submission_criterion_scores_raw_score_nonneg_chk
    await assert.rejects(
      () =>
        prisma.$transaction(async (tx) => {
          await tx.submissionScoreRevision.update({
            where: { id: rev2.id },
            data: { status: SubmissionScoreRevisionStatus.SUPERSEDED },
          });
          const negRev = await tx.submissionScoreRevision.create({
            data: {
              id: 'rev_c3_neg',
              submissionScoreId: score1.id,
              competitionId: comp1.id,
              revisionNumber: 3,
              revisionType: SubmissionScoreRevisionType.ADMIN_CORRECTION,
              status: SubmissionScoreRevisionStatus.FINALIZED,
              previousRevisionId: rev2.id,
              weightedScore: '86.0000',
              correctionReason: 'Negative score attempt',
              createdById: 'adm_c1',
            },
          });
          await tx.submissionCriterionScore.create({
            data: {
              revisionId: negRev.id,
              competitionId: comp1.id,
              criterionId: critA1.id,
              criterionName: 'Technique A',
              criterionMaxScore: 10,
              criterionWeightBps: 6000,
              rawScore: '-0.01',
            },
          });
        }),
      /submission_criterion_scores_raw_score_nonneg_chk/i,
    );

    // Prepare rev3 transaction for per-row historical snapshot rejection checks
    await assert.rejects(
      () =>
        prisma.$transaction(async (tx) => {
          await tx.submissionScoreRevision.update({
            where: { id: rev2.id },
            data: { status: SubmissionScoreRevisionStatus.SUPERSEDED },
          });
          const badRev = await tx.submissionScoreRevision.create({
            data: {
              id: 'rev_c3_b',
              submissionScoreId: score1.id,
              competitionId: comp1.id,
              revisionNumber: 3,
              revisionType: SubmissionScoreRevisionType.ADMIN_CORRECTION,
              status: SubmissionScoreRevisionStatus.FINALIZED,
              previousRevisionId: rev2.id,
              weightedScore: '86.0000',
              correctionReason: 'Adopt B attempt',
              createdById: 'adm_c1',
            },
          });
          // Reject adopting changed live rubric snapshot B
          await tx.submissionCriterionScore.create({
            data: {
              revisionId: badRev.id,
              competitionId: comp1.id,
              criterionId: critA1.id,
              criterionName: 'Technique B',
              criterionMaxScore: 25,
              criterionWeightBps: 5000,
              rawScore: '20.00',
            },
          });
        }),
      /must match previous revision rev_c2 historical snapshot/i,
    );

    // Reject mismatched name, maxScore, weightBps, rawScore > max, foreign criterion, and new criterion
    for (const badItem of [
      {
        criterionId: critA1.id,
        criterionName: 'Wrong Name',
        criterionMaxScore: 10,
        criterionWeightBps: 6000,
        rawScore: '9.00',
        pattern: /historical snapshot/i,
      },
      {
        criterionId: critA1.id,
        criterionName: 'Technique A',
        criterionMaxScore: 12,
        criterionWeightBps: 6000,
        rawScore: '9.00',
        pattern: /historical snapshot/i,
      },
      {
        criterionId: critA1.id,
        criterionName: 'Technique A',
        criterionMaxScore: 10,
        criterionWeightBps: 5000,
        rawScore: '9.00',
        pattern: /historical snapshot/i,
      },
      {
        criterionId: critA1.id,
        criterionName: 'Technique A',
        criterionMaxScore: 10,
        criterionWeightBps: 6000,
        rawScore: '10.01',
        pattern: /exceeds historical criterion max_score|raw_le_snapshot_max_chk/i,
      },
      {
        criterionId: critForeign.id,
        criterionName: 'Foreign',
        criterionMaxScore: 10,
        criterionWeightBps: 10000,
        rawScore: '5.00',
        pattern: /not found in previous revision|foreign key/i,
      },
      {
        criterionId: 'crit_new_b',
        criterionName: 'New Criterion B',
        criterionMaxScore: 10,
        criterionWeightBps: 1,
        rawScore: '5.00',
        pattern: /not found in previous revision/i,
      },
    ]) {
      await assert.rejects(
        () =>
          prisma.$transaction(async (tx) => {
            await tx.submissionScoreRevision.update({
              where: { id: rev2.id },
              data: { status: SubmissionScoreRevisionStatus.SUPERSEDED },
            });
            const badRev = await tx.submissionScoreRevision.create({
              data: {
                id: 'rev_c3_bad',
                submissionScoreId: score1.id,
                competitionId: comp1.id,
                revisionNumber: 3,
                revisionType: SubmissionScoreRevisionType.ADMIN_CORRECTION,
                status: SubmissionScoreRevisionStatus.FINALIZED,
                previousRevisionId: rev2.id,
                weightedScore: '86.0000',
                correctionReason: 'Bad item attempt',
                createdById: 'adm_c1',
              },
            });
            await tx.submissionCriterionScore.create({
              data: {
                revisionId: badRev.id,
                competitionId: comp1.id,
                criterionId: badItem.criterionId,
                criterionName: badItem.criterionName,
                criterionMaxScore: badItem.criterionMaxScore,
                criterionWeightBps: badItem.criterionWeightBps,
                rawScore: badItem.rawScore,
              },
            });
          }),
        (err) => err?.code === 'P2003' || badItem.pattern.test(String(err?.message)),
      );
    }

    // D. Immutability and chain triggers remain effective
    await assert.rejects(
      () =>
        prisma.submissionCriterionScore.update({
          where: { id: scs1.id },
          data: { rawScore: '9.00' },
        }),
      /immutable/i,
    );
    await assert.rejects(
      () =>
        prisma.submissionScoreRevision.delete({
          where: { id: rev2.id },
        }),
      /immutable/i,
    );
    await assert.rejects(
      () =>
        prisma.submissionScoreRevision.create({
          data: {
            submissionScoreId: score1.id,
            competitionId: comp1.id,
            revisionNumber: 3,
            revisionType: SubmissionScoreRevisionType.ADMIN_CORRECTION,
            status: SubmissionScoreRevisionStatus.FINALIZED,
            previousRevisionId: rev2.id,
            weightedScore: '88.0000',
            correctionReason: 'Predecessor not superseded',
            createdById: 'adm_c1',
          },
        }),
      /must be SUPERSEDED/i,
    );
  } finally {
    await cleanup();
  }
});
