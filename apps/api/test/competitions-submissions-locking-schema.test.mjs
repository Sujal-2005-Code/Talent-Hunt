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

  const dbName = `talent_hunt_test_617e2_${crypto.randomBytes(4).toString('hex')}`;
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

async function seedSubmissions(prisma) {
  const suffix = crypto.randomBytes(3).toString('hex');
  const admin = await prisma.user.create({
    data: {
      id: `adm_${suffix}`,
      email: `admin-${suffix}@example.com`,
      fullName: 'Lock Schema Admin',
      passwordHash: 'hash',
      role: UserRole.ADMIN,
      status: AccountStatus.ACTIVE,
      emailVerified: true,
    },
  });

  const talentA = await prisma.user.create({
    data: {
      id: `tal_a_${suffix}`,
      email: `talent-a-${suffix}@example.com`,
      fullName: 'Lock Schema Talent A',
      passwordHash: 'hash',
      role: UserRole.TALENT,
      status: AccountStatus.ACTIVE,
      emailVerified: true,
    },
  });

  const talentB = await prisma.user.create({
    data: {
      id: `tal_b_${suffix}`,
      email: `talent-b-${suffix}@example.com`,
      fullName: 'Lock Schema Talent B',
      passwordHash: 'hash',
      role: UserRole.TALENT,
      status: AccountStatus.ACTIVE,
      emailVerified: true,
    },
  });

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const comp = await prisma.competition.create({
    data: {
      id: `comp_${suffix}`,
      slug: `lock-schema-${suffix}`,
      title: 'Lock Schema Competition',
      description: 'Desc',
      rules: 'Rules',
      participationMode: CompetitionParticipationMode.INDIVIDUAL,
      status: CompetitionStatus.PUBLISHED,
      createdById: admin.id,
      registrationStart: new Date(now - 10 * day),
      registrationEnd: new Date(now - 5 * day),
      competitionStart: new Date(now - 4 * day),
      submissionEnd: new Date(now - 1 * day),
      judgingStart: new Date(now + 1 * day),
      judgingEnd: new Date(now + 3 * day),
      competitionEnd: new Date(now + 4 * day),
    },
  });

  const regA = await prisma.competitionRegistration.create({
    data: {
      id: `reg_a_${suffix}`,
      competitionId: comp.id,
      registrationType: CompetitionRegistrationType.INDIVIDUAL,
      userId: talentA.id,
      status: CompetitionRegistrationStatus.REGISTERED,
    },
  });

  const regB = await prisma.competitionRegistration.create({
    data: {
      id: `reg_b_${suffix}`,
      competitionId: comp.id,
      registrationType: CompetitionRegistrationType.INDIVIDUAL,
      userId: talentB.id,
      status: CompetitionRegistrationStatus.REGISTERED,
    },
  });

  const subA = await prisma.competitionSubmission.create({
    data: {
      id: `sub_a_${suffix}`,
      competitionId: comp.id,
      registrationId: regA.id,
      createdById: talentA.id,
      status: CompetitionSubmissionStatus.SUBMITTED,
      title: 'Submission A',
      summary: 'Summary A',
      currentVersion: 1,
      submittedById: talentA.id,
      submittedAt: new Date(now - 2 * day),
    },
  });

  const subB = await prisma.competitionSubmission.create({
    data: {
      id: `sub_b_${suffix}`,
      competitionId: comp.id,
      registrationId: regB.id,
      createdById: talentB.id,
      status: CompetitionSubmissionStatus.SUBMITTED,
      title: 'Submission B',
      summary: 'Summary B',
      currentVersion: 1,
      submittedById: talentB.id,
      submittedAt: new Date(now - 2 * day),
    },
  });

  const verA = await prisma.competitionSubmissionVersion.create({
    data: {
      id: `ver_a_${suffix}`,
      submissionId: subA.id,
      versionNumber: 1,
      title: 'Submission A',
      summary: 'Summary A',
      externalLinksJson: [],
      mediaSnapshotJson: [],
      submittedByUserId: talentA.id,
      submittedAt: new Date(now - 2 * day),
    },
  });

  const verB = await prisma.competitionSubmissionVersion.create({
    data: {
      id: `ver_b_${suffix}`,
      submissionId: subB.id,
      versionNumber: 1,
      title: 'Submission B',
      summary: 'Summary B',
      externalLinksJson: [],
      mediaSnapshotJson: [],
      submittedByUserId: talentB.id,
      submittedAt: new Date(now - 2 * day),
    },
  });

  return { admin, talentA, talentB, comp, regA, regB, subA, subB, verA, verB };
}

test('Submission locking schema enforces composite version FK, CHECK constraint, immutability, and migration integrity', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();
  try {
    // 1. Verify migration history includes the new forward-only migration
    const migrations = await prisma.$queryRaw`
      SELECT migration_name, finished_at
      FROM "_prisma_migrations"
      WHERE migration_name = '20261223092017_add_submission_locking_foundation'
    `;
    assert.equal(migrations.length, 1);
    assert.ok(migrations[0].finished_at instanceof Date);

    const { admin, subA, subB, verA, verB } = await seedSubmissions(prisma);

    // 2. Cross-submission lockedVersionId is rejected by composite FK
    await assert.rejects(
      () =>
        prisma.competitionSubmission.update({
          where: { id: subA.id },
          data: {
            status: CompetitionSubmissionStatus.LOCKED,
            lockedAt: new Date(),
            lockedVersionId: verB.id,
            lockedById: admin.id,
          },
        }),
      (err) => err?.code === 'P2003' || /foreign key/i.test(String(err?.message)),
    );

    // 3. LOCKED without lockedAt is rejected by PostgreSQL CHECK constraint
    await assert.rejects(
      () =>
        prisma.competitionSubmission.update({
          where: { id: subA.id },
          data: {
            status: CompetitionSubmissionStatus.LOCKED,
            lockedAt: null,
            lockedVersionId: verA.id,
            lockedById: admin.id,
          },
        }),
      (err) => /competition_submissions_locked_fields_chk/i.test(String(err?.message)),
    );

    // 4. LOCKED without lockedVersionId is rejected by PostgreSQL CHECK constraint
    await assert.rejects(
      () =>
        prisma.competitionSubmission.update({
          where: { id: subA.id },
          data: {
            status: CompetitionSubmissionStatus.LOCKED,
            lockedAt: new Date(),
            lockedVersionId: null,
            lockedById: admin.id,
          },
        }),
      (err) => /competition_submissions_locked_fields_chk/i.test(String(err?.message)),
    );

    // 5. Valid LOCKED record with same-submission version and admin lockedById is accepted
    const lockedAtA = new Date();
    const lockedA = await prisma.competitionSubmission.update({
      where: { id: subA.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: lockedAtA,
        lockedVersionId: verA.id,
        lockedById: admin.id,
      },
    });
    assert.equal(lockedA.status, CompetitionSubmissionStatus.LOCKED);
    assert.equal(lockedA.lockedVersionId, verA.id);
    assert.equal(lockedA.lockedById, admin.id);
    assert.ok(lockedA.lockedAt instanceof Date);

    // 6. Valid LOCKED record with null lockedById (system locking) is accepted
    const lockedAtB = new Date();
    const lockedB = await prisma.competitionSubmission.update({
      where: { id: subB.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: lockedAtB,
        lockedVersionId: verB.id,
        lockedById: null,
      },
    });
    assert.equal(lockedB.status, CompetitionSubmissionStatus.LOCKED);
    assert.equal(lockedB.lockedVersionId, verB.id);
    assert.equal(lockedB.lockedById, null);

    // 7. LOCKED -> DISQUALIFIED retaining lockedAt & lockedVersionId is accepted by CHECK constraint
    const disqA = await prisma.competitionSubmission.update({
      where: { id: subA.id },
      data: {
        status: CompetitionSubmissionStatus.DISQUALIFIED,
        disqualifiedAt: new Date(),
        disqualificationReason: 'Policy violation after locking',
      },
    });
    assert.equal(disqA.status, CompetitionSubmissionStatus.DISQUALIFIED);
    assert.equal(disqA.lockedVersionId, verA.id);
    assert.ok(disqA.lockedAt instanceof Date);

    // 8. Existing immutable version triggers still reject UPDATE and DELETE
    await assert.rejects(
      () =>
        prisma.$executeRaw`
          UPDATE "competition_submission_versions"
          SET "title" = 'Tampered'
          WHERE "id" = ${verA.id}
        `,
      /immutable/i,
    );

    await assert.rejects(
      () =>
        prisma.$executeRaw`
          DELETE FROM "competition_submission_versions"
          WHERE "id" = ${verA.id}
        `,
      /immutable|restrict|foreign key/i,
    );
  } finally {
    await cleanup();
  }
});
