import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import {
  AccountStatus,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionAuditAction,
  CompetitionSubmissionStatus,
  OnboardingProgressState,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { CompetitionEligibilityService } from '../dist/competitions/competition-eligibility.service.js';
import { CompetitionsSubmissionsController } from '../dist/competitions/competitions-submissions.controller.js';
import { CompetitionsSubmissionsService } from '../dist/competitions/competitions-submissions.service.js';
import { CreateSubmissionDraftDto } from '../dist/competitions/dto/create-submission-draft.dto.js';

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

  const dbName = `talent_hunt_test_617b_${crypto.randomBytes(4).toString('hex')}`;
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

test('CreateSubmissionDraftDto validates, trims, deduplicates, and rejects invalid/unknown fields', async () => {
  const valid = await pipe.transform(
    {
      title: '  My Solo Entry  ',
      summary: '  Short summary  ',
      description: '  Detailed project notes  ',
      externalLinks: [
        '  https://example.com/demo  ',
        'https://example.com/demo',
        'https://github.com/talent/entry',
      ],
    },
    { type: 'body', metatype: CreateSubmissionDraftDto },
  );

  assert.equal(valid.title, 'My Solo Entry');
  assert.equal(valid.summary, 'Short summary');
  assert.equal(valid.description, 'Detailed project notes');
  assert.deepEqual(valid.externalLinks, [
    'https://example.com/demo',
    'https://github.com/talent/entry',
  ]);

  // Unknown field rejected
  await assert.rejects(() =>
    pipe.transform(
      { title: 'Valid', summary: 'Valid', status: 'SUBMITTED' },
      { type: 'body', metatype: CreateSubmissionDraftDto },
    ),
  );

  // Oversized title/summary/description rejected
  await assert.rejects(() =>
    pipe.transform(
      { title: 'a'.repeat(161), summary: 'Valid' },
      { type: 'body', metatype: CreateSubmissionDraftDto },
    ),
  );
  await assert.rejects(() =>
    pipe.transform(
      { title: 'Valid', summary: 'a'.repeat(501) },
      { type: 'body', metatype: CreateSubmissionDraftDto },
    ),
  );
  await assert.rejects(() =>
    pipe.transform(
      { title: 'Valid', summary: 'Valid', description: 'a'.repeat(8001) },
      { type: 'body', metatype: CreateSubmissionDraftDto },
    ),
  );

  // HTTP (non-HTTPS) link rejected
  await assert.rejects(() =>
    pipe.transform(
      { title: 'Valid', summary: 'Valid', externalLinks: ['http://example.com/demo'] },
      { type: 'body', metatype: CreateSubmissionDraftDto },
    ),
  );

  // > 5 external links rejected
  await assert.rejects(() =>
    pipe.transform(
      {
        title: 'Valid',
        summary: 'Valid',
        externalLinks: [
          'https://example.com/1',
          'https://example.com/2',
          'https://example.com/3',
          'https://example.com/4',
          'https://example.com/5',
          'https://example.com/6',
        ],
      },
      { type: 'body', metatype: CreateSubmissionDraftDto },
    ),
  );
});

test('Individual competition submission draft creation, retrieval, concurrency, and lifecycle guards (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();

  try {
    const eligibilityService = new CompetitionEligibilityService(prisma);
    const service = new CompetitionsSubmissionsService(prisma, eligibilityService);
    const controller = new CompetitionsSubmissionsController(service);

    // Seed TALENT role
    const talentRole = await prisma.role.upsert({
      where: { name: UserRole.TALENT },
      update: {},
      create: { name: UserRole.TALENT, description: 'Talent role', isSystem: true },
    });

    const createTalentUser = async (id, username) => {
      await prisma.user.create({
        data: {
          id,
          fullName: `User ${username}`,
          email: `${username}@example.test`,
          passwordHash: 'hash_placeholder',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
          userRoles: { create: { roleId: talentRole.id } },
          userProfile: {
            create: {
              username,
              displayName: `Display ${username}`,
              commonStatus: OnboardingProgressState.COMPLETED,
            },
          },
          talentProfile: {
            create: {
              onboardingStatus: OnboardingProgressState.COMPLETED,
            },
          },
        },
      });
      return {
        id,
        email: `${username}@example.test`,
        fullName: `User ${username}`,
        roles: [UserRole.TALENT],
        permissions: ['competition:participate'],
      };
    };

    const user1 = await createTalentUser('usr_draft_1', 'draft_user_1');
    const user2 = await createTalentUser('usr_draft_2', 'draft_user_2');
    const userUnregistered = await createTalentUser('usr_draft_unreg', 'draft_user_unreg');
    const userWithdrawn = await createTalentUser('usr_draft_wd', 'draft_user_wd');
    const userCancelled = await createTalentUser('usr_draft_can', 'draft_user_can');
    const userDisqualified = await createTalentUser('usr_draft_dq', 'draft_user_dq');

    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;

    const compOpen = await prisma.competition.create({
      data: {
        id: 'comp_open_1',
        slug: 'open-solo-comp',
        title: 'Open Solo Competition',
        description: 'Open comp',
        rules: 'Follow rules',
        participationMode: CompetitionParticipationMode.BOTH,
        status: CompetitionStatus.PUBLISHED,
        createdById: user1.id,
        registrationStart: new Date(now - 5 * day),
        registrationEnd: new Date(now + 2 * day),
        competitionStart: new Date(now - 1 * day),
        submissionEnd: new Date(now + 5 * day),
        judgingStart: new Date(now + 6 * day),
        judgingEnd: new Date(now + 8 * day),
        competitionEnd: new Date(now + 9 * day),
      },
    });

    const compNotStarted = await prisma.competition.create({
      data: {
        id: 'comp_future_1',
        slug: 'future-solo-comp',
        title: 'Future Solo Competition',
        description: 'Future comp',
        rules: 'Follow rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: user1.id,
        registrationStart: new Date(now - 2 * day),
        registrationEnd: new Date(now + 2 * day),
        competitionStart: new Date(now + 1 * day),
        submissionEnd: new Date(now + 5 * day),
        judgingStart: new Date(now + 6 * day),
        judgingEnd: new Date(now + 8 * day),
        competitionEnd: new Date(now + 9 * day),
      },
    });

    const compClosed = await prisma.competition.create({
      data: {
        id: 'comp_closed_1',
        slug: 'closed-solo-comp',
        title: 'Closed Solo Competition',
        description: 'Closed comp',
        rules: 'Follow rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: user1.id,
        registrationStart: new Date(now - 10 * day),
        registrationEnd: new Date(now - 5 * day),
        competitionStart: new Date(now - 8 * day),
        submissionEnd: new Date(now - 1 * day),
        judgingStart: new Date(now + 1 * day),
        judgingEnd: new Date(now + 3 * day),
        competitionEnd: new Date(now + 4 * day),
      },
    });

    const reg1 = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_1',
        competitionId: compOpen.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: user1.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });

    const reg2 = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_2',
        competitionId: compOpen.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: user2.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });

    await prisma.competitionRegistration.createMany({
      data: [
        {
          id: 'reg_wd',
          competitionId: compOpen.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: userWithdrawn.id,
          status: CompetitionRegistrationStatus.WITHDRAWN,
          withdrawnAt: new Date(),
        },
        {
          id: 'reg_can',
          competitionId: compOpen.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: userCancelled.id,
          status: CompetitionRegistrationStatus.CANCELLED,
        },
        {
          id: 'reg_dq',
          competitionId: compOpen.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: userDisqualified.id,
          status: CompetitionRegistrationStatus.DISQUALIFIED,
        },
        {
          id: 'reg_future',
          competitionId: compNotStarted.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: user1.id,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        {
          id: 'reg_closed',
          competitionId: compClosed.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: user1.id,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
      ],
    });

    // 15. GET returns 404 when no draft exists
    await assert.rejects(
      () => controller.getIndividualSubmission(user1, compOpen.slug),
      NotFoundException,
    );

    // 1–5. Successful individual draft creation via controller
    const createRes = await controller.createIndividualDraft(user1, compOpen.slug, {
      title: 'Solo Vocal Performance',
      summary: 'Acoustic live recording',
      description: 'Recorded in one take.',
      externalLinks: ['https://example.com/vocal'],
    });
    assert.equal(createRes.success, true);
    assert.equal(createRes.data.submission.registrationId, reg1.id);
    assert.equal(createRes.data.submission.competitionId, compOpen.id);
    assert.equal(createRes.data.submission.status, CompetitionSubmissionStatus.DRAFT);
    assert.equal(createRes.data.submission.currentVersion, 0);

    const audits = await prisma.competitionSubmissionAuditLog.findMany({
      where: { submissionId: createRes.data.submission.id },
    });
    assert.equal(audits.length, 1);
    assert.equal(audits[0].action, CompetitionSubmissionAuditAction.DRAFT_CREATED);

    const versions = await prisma.competitionSubmissionVersion.findMany({
      where: { submissionId: createRes.data.submission.id },
    });
    assert.equal(versions.length, 0);

    // 6. Duplicate draft creation returns 409
    await assert.rejects(
      () =>
        service.createIndividualDraft(user1, compOpen.slug, {
          title: 'Duplicate',
          summary: 'Duplicate',
        }),
      ConflictException,
    );

    // 7. Concurrent draft creation for user2 produces exactly one submission
    const [c1, c2] = await Promise.allSettled([
      service.createIndividualDraft(user2, compOpen.slug, {
        title: 'Concurrent A',
        summary: 'Concurrent summary A',
      }),
      service.createIndividualDraft(user2, compOpen.slug, {
        title: 'Concurrent B',
        summary: 'Concurrent summary B',
      }),
    ]);
    assert.equal([c1, c2].filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal([c1, c2].filter((r) => r.status === 'rejected').length, 1);
    const rejected = c1.status === 'rejected' ? c1.reason : c2.reason;
    assert.ok(rejected instanceof ConflictException);
    const user2Subs = await prisma.competitionSubmission.findMany({
      where: { registrationId: reg2.id },
    });
    assert.equal(user2Subs.length, 1);

    // 8. Unregistered user rejected
    await assert.rejects(
      () =>
        service.createIndividualDraft(userUnregistered, compOpen.slug, {
          title: 'No Reg',
          summary: 'No Reg',
        }),
      NotFoundException,
    );

    // 9 & 13. GET retrieves only user's own submission; wrong user cannot access user1's draft
    const getUser1 = await controller.getIndividualSubmission(user1, compOpen.slug);
    assert.equal(getUser1.data.submission.id, createRes.data.submission.id);
    const getUser2 = await controller.getIndividualSubmission(user2, compOpen.slug);
    assert.notEqual(getUser2.data.submission.id, createRes.data.submission.id);
    await assert.rejects(
      () => controller.getIndividualSubmission(userUnregistered, compOpen.slug),
      NotFoundException,
    );

    // 14. GET never modifies updatedAt, audit logs, or versions
    const beforeGet = await prisma.competitionSubmission.findUnique({
      where: { id: createRes.data.submission.id },
    });
    await controller.getIndividualSubmission(user1, compOpen.slug);
    const afterGet = await prisma.competitionSubmission.findUnique({
      where: { id: createRes.data.submission.id },
    });
    assert.equal(beforeGet?.updatedAt.getTime(), afterGet?.updatedAt.getTime());
    assert.equal(
      await prisma.competitionSubmissionAuditLog.count({
        where: { submissionId: createRes.data.submission.id },
      }),
      1,
    );
    assert.equal(
      await prisma.competitionSubmissionVersion.count({
        where: { submissionId: createRes.data.submission.id },
      }),
      0,
    );

    // 10. Withdrawn, cancelled, and disqualified registrations rejected
    await assert.rejects(
      () =>
        service.createIndividualDraft(userWithdrawn, compOpen.slug, {
          title: 'Withdrawn',
          summary: 'Withdrawn',
        }),
      ConflictException,
    );
    await assert.rejects(
      () =>
        service.createIndividualDraft(userCancelled, compOpen.slug, {
          title: 'Cancelled',
          summary: 'Cancelled',
        }),
      ConflictException,
    );
    await assert.rejects(
      () =>
        service.createIndividualDraft(userDisqualified, compOpen.slug, {
          title: 'Disqualified',
          summary: 'Disqualified',
        }),
      ForbiddenException,
    );

    // 11. Competition outside submission window rejected
    await assert.rejects(
      () =>
        service.createIndividualDraft(user1, compNotStarted.slug, {
          title: 'Too Early',
          summary: 'Too Early',
        }),
      ConflictException,
    );
    await assert.rejects(
      () =>
        service.createIndividualDraft(user1, compClosed.slug, {
          title: 'Too Late',
          summary: 'Too Late',
        }),
      ConflictException,
    );
  } finally {
    await cleanup();
  }
});
