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
import { MediaService } from '../dist/media/media.service.js';
import { CreateSubmissionDraftDto } from '../dist/competitions/dto/create-submission-draft.dto.js';
import { UpdateSubmissionDraftDto } from '../dist/competitions/dto/update-submission-draft.dto.js';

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

test('UpdateSubmissionDraftDto validates partial updates, rejects null, unknown fields, and invalid URLs', async () => {
  const partialTitle = await pipe.transform(
    { title: '  Updated Title  ' },
    { type: 'body', metatype: UpdateSubmissionDraftDto },
  );
  assert.equal(partialTitle.title, 'Updated Title');
  assert.equal(partialTitle.summary, undefined);
  assert.equal(partialTitle.description, undefined);
  assert.equal(partialTitle.externalLinks, undefined);

  const dedupedLinks = await pipe.transform(
    {
      externalLinks: [
        '  https://example.com/a  ',
        'https://example.com/a',
        'https://example.com/b',
      ],
    },
    { type: 'body', metatype: UpdateSubmissionDraftDto },
  );
  assert.deepEqual(dedupedLinks.externalLinks, ['https://example.com/a', 'https://example.com/b']);

  // Explicit null rejected for non-nullable fields
  await assert.rejects(() =>
    pipe.transform({ title: null }, { type: 'body', metatype: UpdateSubmissionDraftDto }),
  );
  await assert.rejects(() =>
    pipe.transform({ summary: null }, { type: 'body', metatype: UpdateSubmissionDraftDto }),
  );
  await assert.rejects(() =>
    pipe.transform({ externalLinks: null }, { type: 'body', metatype: UpdateSubmissionDraftDto }),
  );

  // Unknown property rejected
  await assert.rejects(() =>
    pipe.transform(
      { title: 'Valid', status: 'LOCKED' },
      { type: 'body', metatype: UpdateSubmissionDraftDto },
    ),
  );

  // Invalid title/summary lengths rejected
  await assert.rejects(() =>
    pipe.transform({ title: '   ' }, { type: 'body', metatype: UpdateSubmissionDraftDto }),
  );
  await assert.rejects(() =>
    pipe.transform(
      { title: 'a'.repeat(161) },
      { type: 'body', metatype: UpdateSubmissionDraftDto },
    ),
  );
  await assert.rejects(() =>
    pipe.transform({ summary: '' }, { type: 'body', metatype: UpdateSubmissionDraftDto }),
  );
  await assert.rejects(() =>
    pipe.transform(
      { summary: 'a'.repeat(501) },
      { type: 'body', metatype: UpdateSubmissionDraftDto },
    ),
  );

  // > 5 links, non-HTTPS, invalid URL, overlong URL rejected
  await assert.rejects(() =>
    pipe.transform(
      {
        externalLinks: [
          'https://example.com/1',
          'https://example.com/2',
          'https://example.com/3',
          'https://example.com/4',
          'https://example.com/5',
          'https://example.com/6',
        ],
      },
      { type: 'body', metatype: UpdateSubmissionDraftDto },
    ),
  );
  await assert.rejects(() =>
    pipe.transform(
      { externalLinks: ['http://example.com/insecure'] },
      { type: 'body', metatype: UpdateSubmissionDraftDto },
    ),
  );
  await assert.rejects(() =>
    pipe.transform(
      { externalLinks: ['not-a-valid-url'] },
      { type: 'body', metatype: UpdateSubmissionDraftDto },
    ),
  );
  await assert.rejects(() =>
    pipe.transform(
      { externalLinks: [`https://example.com/${'x'.repeat(490)}`] },
      { type: 'body', metatype: UpdateSubmissionDraftDto },
    ),
  );
});

test('Individual competition submission draft creation, retrieval, concurrency, and lifecycle guards (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();

  try {
    const eligibilityService = new CompetitionEligibilityService(prisma);
    const mediaService = new MediaService(
      prisma,
      { get: () => undefined },
      { deleteAsset: async () => {} },
    );
    const service = new CompetitionsSubmissionsService(prisma, eligibilityService, mediaService);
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

    // === Task 6.1.7B.2: PATCH /submission/draft tests ===
    const fixedNow = new Date(now);

    // Empty PATCH body rejected
    await assert.rejects(
      () => controller.updateIndividualDraft(user1, compOpen.slug, {}),
      BadRequestException,
    );

    // 1. Update title only (omitted fields remain unchanged)
    const patchTitle = await service.updateIndividualDraft(
      user1,
      compOpen.slug,
      { title: 'Updated Solo Title' },
      fixedNow,
    );
    assert.equal(patchTitle.submission.title, 'Updated Solo Title');
    assert.equal(patchTitle.submission.summary, 'Acoustic live recording');
    assert.equal(patchTitle.submission.description, 'Recorded in one take.');
    assert.deepEqual(patchTitle.submission.externalLinks, ['https://example.com/vocal']);

    // 2. Update summary only
    const patchSummary = await service.updateIndividualDraft(
      user1,
      compOpen.slug,
      { summary: 'Updated acoustic summary' },
      fixedNow,
    );
    assert.equal(patchSummary.submission.title, 'Updated Solo Title');
    assert.equal(patchSummary.submission.summary, 'Updated acoustic summary');

    // 3. Update description only
    const patchDesc = await service.updateIndividualDraft(
      user1,
      compOpen.slug,
      { description: 'Updated full notes.' },
      fixedNow,
    );
    assert.equal(patchDesc.submission.description, 'Updated full notes.');
    assert.equal(patchDesc.submission.summary, 'Updated acoustic summary');

    // 4. Update externalLinks only
    const patchLinks = await service.updateIndividualDraft(
      user1,
      compOpen.slug,
      { externalLinks: ['https://example.com/v2', 'https://github.com/example/v2'] },
      fixedNow,
    );
    assert.deepEqual(patchLinks.submission.externalLinks, [
      'https://example.com/v2',
      'https://github.com/example/v2',
    ]);

    // 5. Update multiple fields together via controller
    const patchMulti = await controller.updateIndividualDraft(user1, compOpen.slug, {
      title: 'Final Draft Title',
      summary: 'Final Draft Summary',
    });
    assert.equal(patchMulti.success, true);
    assert.equal(patchMulti.data.submission.title, 'Final Draft Title');
    assert.equal(patchMulti.data.submission.summary, 'Final Draft Summary');
    assert.equal(patchMulti.data.submission.description, 'Updated full notes.');

    // 21 & 22. Audit logs record DRAFT_UPDATED with updatedFields; 0 versions created
    const user1Audits = await prisma.competitionSubmissionAuditLog.findMany({
      where: { submissionId: createRes.data.submission.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    assert.equal(user1Audits.length, 6); // 1 DRAFT_CREATED + 5 DRAFT_UPDATED
    assert.equal(user1Audits[1].action, CompetitionSubmissionAuditAction.DRAFT_UPDATED);
    assert.deepEqual(user1Audits[1].metadata, { updatedFields: ['title'] });
    assert.deepEqual(user1Audits[5].metadata, { updatedFields: ['title', 'summary'] });
    assert.equal(
      await prisma.competitionSubmissionVersion.count({
        where: { submissionId: createRes.data.submission.id },
      }),
      0,
    );

    // 15, 16, 17. Missing, withdrawn, cancelled, disqualified registrations rejected on PATCH
    await assert.rejects(
      () =>
        service.updateIndividualDraft(
          userUnregistered,
          compOpen.slug,
          { title: 'No Reg' },
          fixedNow,
        ),
      NotFoundException,
    );
    await assert.rejects(
      () => service.updateIndividualDraft(userWithdrawn, compOpen.slug, { title: 'WD' }, fixedNow),
      ConflictException,
    );
    await assert.rejects(
      () => service.updateIndividualDraft(userCancelled, compOpen.slug, { title: 'CAN' }, fixedNow),
      ConflictException,
    );
    await assert.rejects(
      () =>
        service.updateIndividualDraft(userDisqualified, compOpen.slug, { title: 'DQ' }, fixedNow),
      ForbiddenException,
    );

    // 18. Missing submission returns 404 on PATCH
    await assert.rejects(
      () =>
        service.updateIndividualDraft(
          user1,
          compNotStarted.slug,
          { title: 'No Draft' },
          new Date(now + 2 * day),
        ),
      NotFoundException,
    );

    // 20. Outside submission window (including exact submissionEnd boundary) rejected
    await assert.rejects(
      () =>
        service.updateIndividualDraft(
          user1,
          compOpen.slug,
          { title: 'Before Start' },
          new Date(compOpen.competitionStart.getTime() - 1),
        ),
      ConflictException,
    );
    await assert.rejects(
      () =>
        service.updateIndividualDraft(
          user1,
          compOpen.slug,
          { title: 'At Exact End' },
          compOpen.submissionEnd,
        ),
      ConflictException,
    );

    // 23. Concurrent PATCH requests serialize cleanly and preserve valid state & audit logs
    const [p1, p2] = await Promise.allSettled([
      service.updateIndividualDraft(
        user2,
        compOpen.slug,
        { title: 'Concurrent Patch 1' },
        fixedNow,
      ),
      service.updateIndividualDraft(
        user2,
        compOpen.slug,
        { summary: 'Concurrent Summary 2' },
        fixedNow,
      ),
    ]);
    assert.equal(p1.status, 'fulfilled');
    assert.equal(p2.status, 'fulfilled');
    const user2Final = await prisma.competitionSubmission.findUnique({
      where: { registrationId: reg2.id },
      include: { auditLogs: true },
    });
    assert.equal(user2Final?.title, 'Concurrent Patch 1');
    assert.equal(user2Final?.summary, 'Concurrent Summary 2');
    assert.equal(user2Final?.auditLogs.length, 3); // 1 DRAFT_CREATED + 2 DRAFT_UPDATED

    // 19. SUBMITTED, LOCKED, and DISQUALIFIED submissions cannot be updated
    for (const blockedStatus of [
      CompetitionSubmissionStatus.SUBMITTED,
      CompetitionSubmissionStatus.DISQUALIFIED,
    ]) {
      await prisma.competitionSubmission.update({
        where: { id: createRes.data.submission.id },
        data: {
          status: blockedStatus,
          disqualifiedAt:
            blockedStatus === CompetitionSubmissionStatus.DISQUALIFIED ? new Date() : null,
        },
      });
      await assert.rejects(
        () =>
          service.updateIndividualDraft(
            user1,
            compOpen.slug,
            { title: `Blocked ${blockedStatus}` },
            fixedNow,
          ),
        ConflictException,
      );
    }

    const lockedVersion = await prisma.competitionSubmissionVersion.create({
      data: {
        submissionId: user2Final.id,
        versionNumber: 1,
        title: user2Final.title,
        summary: user2Final.summary,
        description: user2Final.description,
        externalLinksJson: user2Final.externalLinks,
        mediaSnapshotJson: [],
        submittedByUserId: user2.id,
        submittedAt: fixedNow,
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: user2Final.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        currentVersion: 1,
        lockedAt: fixedNow,
        lockedVersionId: lockedVersion.id,
        lockedById: null,
      },
    });
    await assert.rejects(
      () =>
        service.updateIndividualDraft(user2, compOpen.slug, { title: 'Blocked LOCKED' }, fixedNow),
      ConflictException,
    );

    // 24. GET remains read-only after updates
    const beforeFinalGet = await prisma.competitionSubmission.findUnique({
      where: { id: createRes.data.submission.id },
    });
    await controller.getIndividualSubmission(user1, compOpen.slug);
    const afterFinalGet = await prisma.competitionSubmission.findUnique({
      where: { id: createRes.data.submission.id },
    });
    assert.equal(beforeFinalGet?.updatedAt.getTime(), afterFinalGet?.updatedAt.getTime());
    assert.equal(
      await prisma.competitionSubmissionVersion.count({
        where: { submissionId: createRes.data.submission.id },
      }),
      0,
    );
  } finally {
    await cleanup();
  }
});
