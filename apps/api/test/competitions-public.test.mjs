import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { BadRequestException, NotFoundException, ValidationPipe } from '@nestjs/common';
import {
  CompetitionParticipationMode,
  CompetitionStatus,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { calculateCompetitionPhase } from '../dist/competitions/competition-phase.utils.js';
import { CompetitionsPublicController } from '../dist/competitions/competitions-public.controller.js';
import { CompetitionsPublicService } from '../dist/competitions/competitions-public.service.js';
import { ListPublicCompetitionsQueryDto } from '../dist/competitions/dto/list-public-competitions-query.dto.js';

test('calculateCompetitionPhase handles all 9 phases and exact UTC [start, end) boundaries', () => {
  // Timeline with distinct gaps so every single phase is reachable:
  // regStart:    10:00
  // compStart:   12:00 (gap after regEnd 11:00 -> PRE_COMPETITION)
  // regEnd:      11:00
  // subEnd:      14:00
  // judgStart:   15:00 (gap after subEnd 14:00 -> AWAITING_JUDGING)
  // judgEnd:     16:00
  // compEnd:     17:00 (gap after judgEnd 16:00 -> CLOSING_WINDOW)
  const gappedTimeline = {
    registrationStart: new Date('2027-01-10T10:00:00.000Z'),
    registrationEnd: new Date('2027-01-10T11:00:00.000Z'),
    competitionStart: new Date('2027-01-10T12:00:00.000Z'),
    submissionEnd: new Date('2027-01-10T14:00:00.000Z'),
    judgingStart: new Date('2027-01-10T15:00:00.000Z'),
    judgingEnd: new Date('2027-01-10T16:00:00.000Z'),
    competitionEnd: new Date('2027-01-10T17:00:00.000Z'),
  };

  assert.equal(
    calculateCompetitionPhase(gappedTimeline, new Date('2027-01-10T09:59:59.999Z')),
    'UPCOMING',
  );
  assert.equal(
    calculateCompetitionPhase(gappedTimeline, new Date('2027-01-10T10:00:00.000Z')),
    'REGISTRATION_OPEN',
  );
  assert.equal(
    calculateCompetitionPhase(gappedTimeline, new Date('2027-01-10T10:59:59.999Z')),
    'REGISTRATION_OPEN',
  );
  assert.equal(
    calculateCompetitionPhase(gappedTimeline, new Date('2027-01-10T11:00:00.000Z')),
    'PRE_COMPETITION',
  );
  assert.equal(
    calculateCompetitionPhase(gappedTimeline, new Date('2027-01-10T12:00:00.000Z')),
    'SUBMISSION_OPEN',
  );
  assert.equal(
    calculateCompetitionPhase(gappedTimeline, new Date('2027-01-10T14:00:00.000Z')),
    'AWAITING_JUDGING',
  );
  assert.equal(
    calculateCompetitionPhase(gappedTimeline, new Date('2027-01-10T15:00:00.000Z')),
    'JUDGING',
  );
  assert.equal(
    calculateCompetitionPhase(gappedTimeline, new Date('2027-01-10T16:00:00.000Z')),
    'CLOSING_WINDOW',
  );
  assert.equal(
    calculateCompetitionPhase(gappedTimeline, new Date('2027-01-10T17:00:00.000Z')),
    'AWAITING_RESULTS',
  );

  // Overlapping registration + submission timeline (compStart < regEnd):
  const overlappingTimeline = {
    registrationStart: new Date('2027-01-10T10:00:00.000Z'),
    competitionStart: new Date('2027-01-10T10:30:00.000Z'),
    registrationEnd: new Date('2027-01-10T12:00:00.000Z'),
    submissionEnd: new Date('2027-01-10T14:00:00.000Z'),
    judgingStart: new Date('2027-01-10T14:00:00.000Z'),
    judgingEnd: new Date('2027-01-10T16:00:00.000Z'),
    competitionEnd: new Date('2027-01-10T16:00:00.000Z'),
  };

  assert.equal(
    calculateCompetitionPhase(overlappingTimeline, new Date('2027-01-10T10:29:59.999Z')),
    'REGISTRATION_OPEN',
  );
  assert.equal(
    calculateCompetitionPhase(overlappingTimeline, new Date('2027-01-10T10:30:00.000Z')),
    'REGISTRATION_AND_SUBMISSION_OPEN',
  );
  assert.equal(
    calculateCompetitionPhase(overlappingTimeline, new Date('2027-01-10T12:00:00.000Z')),
    'SUBMISSION_OPEN',
  );
  assert.equal(
    calculateCompetitionPhase(overlappingTimeline, new Date('2027-01-10T14:00:00.000Z')),
    'JUDGING',
  );
  assert.equal(
    calculateCompetitionPhase(overlappingTimeline, new Date('2027-01-10T16:00:00.000Z')),
    'AWAITING_RESULTS',
  );
});

test('ListPublicCompetitionsQueryDto enforces limit <= 50 and rejects invalid filters', async () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  await assert.rejects(
    () =>
      pipe.transform({ limit: '51' }, { type: 'query', metatype: ListPublicCompetitionsQueryDto }),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      pipe.transform({ page: '0' }, { type: 'query', metatype: ListPublicCompetitionsQueryDto }),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      pipe.transform(
        { participationMode: 'INVALID' },
        { type: 'query', metatype: ListPublicCompetitionsQueryDto },
      ),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      pipe.transform(
        { phase: 'BOGUS' },
        { type: 'query', metatype: ListPublicCompetitionsQueryDto },
      ),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      pipe.transform(
        { status: 'DRAFT' },
        { type: 'query', metatype: ListPublicCompetitionsQueryDto },
      ),
    BadRequestException,
  );

  const valid = await pipe.transform(
    { page: '2', limit: '25', search: '  singing  ', participationMode: 'TEAM', phase: 'UPCOMING' },
    { type: 'query', metatype: ListPublicCompetitionsQueryDto },
  );
  assert.equal(valid.page, 2);
  assert.equal(valid.limit, 25);
  assert.equal(valid.search, 'singing');
  assert.equal(valid.participationMode, CompetitionParticipationMode.TEAM);
  assert.equal(valid.phase, 'UPCOMING');
});

test('Live PostgreSQL public competition discovery, filters, pagination, sorting, and security isolation', async () => {
  const prisma = new PrismaClient();
  await prisma.$connect();

  const service = new CompetitionsPublicService(prisma);
  const controller = new CompetitionsPublicController(service);
  const runId = crypto.randomBytes(4).toString('hex');
  const creatorId = `pub_creator_${runId}`;
  const createdCompetitionIds = [];

  let catMusicId;
  let catCodeId;
  let skillVocalId;
  let skillTsId;
  let bannerId;

  const baseDate = new Date('2028-06-01T00:00:00.000Z');
  const day = 24 * 60 * 60 * 1000;
  const makeDates = (startOffsetDays) => ({
    registrationStart: new Date(baseDate.getTime() + startOffsetDays * day),
    registrationEnd: new Date(baseDate.getTime() + (startOffsetDays + 5) * day),
    competitionStart: new Date(baseDate.getTime() + (startOffsetDays + 2) * day),
    submissionEnd: new Date(baseDate.getTime() + (startOffsetDays + 10) * day),
    judgingStart: new Date(baseDate.getTime() + (startOffsetDays + 11) * day),
    judgingEnd: new Date(baseDate.getTime() + (startOffsetDays + 14) * day),
    competitionEnd: new Date(baseDate.getTime() + (startOffsetDays + 15) * day),
  });

  try {
    await prisma.user.create({
      data: {
        id: creatorId,
        fullName: 'Secret Admin Name',
        email: `${creatorId}@example.test`,
        passwordHash: 'hash_placeholder',
        role: UserRole.ADMIN,
        status: 'ACTIVE',
        emailVerified: true,
      },
    });

    const catMusic = await prisma.talentCategory.create({
      data: { slug: `pub-music-${runId}`, name: `Music ${runId}`, isActive: true },
    });
    catMusicId = catMusic.id;

    const catCode = await prisma.talentCategory.create({
      data: { slug: `pub-code-${runId}`, name: `Code ${runId}`, isActive: true },
    });
    catCodeId = catCode.id;

    const skillVocal = await prisma.skill.create({
      data: {
        slug: `pub-vocal-${runId}`,
        name: `Vocal ${runId}`,
        categoryId: catMusicId,
        isActive: true,
      },
    });
    skillVocalId = skillVocal.id;

    const skillTs = await prisma.skill.create({
      data: {
        slug: `pub-ts-${runId}`,
        name: `TypeScript ${runId}`,
        categoryId: catCodeId,
        isActive: true,
      },
    });
    skillTsId = skillTs.id;

    const banner = await prisma.mediaAsset.create({
      data: {
        ownerId: creatorId,
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.GENERAL_TALENT,
        provider: 'cloudinary',
        providerAssetId: `pub_banner_${runId}`,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/pub_${runId}.jpg`,
        thumbnailUrl: `https://res.cloudinary.com/demo/image/upload/c_thumb/pub_${runId}.jpg`,
        width: 1200,
        height: 630,
        mimeType: 'image/jpeg',
        sizeBytes: 120000,
        status: MediaProcessingStatus.READY,
      },
    });
    bannerId = banner.id;

    const pubSlug1 = `vocal-cup-${runId}`;
    const pubSlug2 = `code-sprint-${runId}`;
    const pubSlug3 = `code-tie-${runId}`;
    const draftSlug = `hidden-draft-${runId}`;
    const cancelledSlug = `hidden-cancelled-${runId}`;
    const archivedSlug = `hidden-archived-${runId}`;

    const pub1 = await prisma.competition.create({
      data: {
        slug: pubSlug1,
        title: `Global Vocal Cup ${runId}`,
        description: `Singing showcase ${runId}`,
        rules: 'Original vocals only.',
        categoryId: catMusicId,
        bannerMediaId: bannerId,
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        minTeamSize: 1,
        maxTeamSize: 1,
        maxParticipants: 200,
        status: CompetitionStatus.PUBLISHED,
        publishedAt: new Date('2028-05-01T10:00:00.000Z'),
        publishedById: creatorId,
        createdById: creatorId,
        ...makeDates(10),
        eligibleSkills: { create: [{ skillId: skillVocalId }] },
      },
    });
    createdCompetitionIds.push(pub1.id);

    const pub2 = await prisma.competition.create({
      data: {
        slug: pubSlug2,
        title: `Backend Code Sprint ${runId}`,
        description: `Algorithm and API challenge ${runId}`,
        rules: 'Clean architecture required.',
        categoryId: catCodeId,
        participationMode: CompetitionParticipationMode.TEAM,
        minTeamSize: 2,
        maxTeamSize: 4,
        maxParticipants: 50,
        status: CompetitionStatus.PUBLISHED,
        publishedAt: new Date('2028-05-02T10:00:00.000Z'),
        publishedById: creatorId,
        createdById: creatorId,
        ...makeDates(5),
        eligibleSkills: { create: [{ skillId: skillTsId }] },
      },
    });
    createdCompetitionIds.push(pub2.id);

    // Same dates as pub2 to verify stable ordering
    const pub3 = await prisma.competition.create({
      data: {
        slug: pubSlug3,
        title: `TypeScript Tie Breaker ${runId}`,
        description: `Same dates coding challenge ${runId}`,
        rules: 'Strict TypeScript.',
        categoryId: catCodeId,
        participationMode: CompetitionParticipationMode.BOTH,
        minTeamSize: 1,
        maxTeamSize: 3,
        status: CompetitionStatus.PUBLISHED,
        publishedAt: new Date('2028-05-03T10:00:00.000Z'),
        publishedById: creatorId,
        createdById: creatorId,
        ...makeDates(5),
        eligibleSkills: { create: [{ skillId: skillTsId }] },
      },
    });
    createdCompetitionIds.push(pub3.id);

    const draft = await prisma.competition.create({
      data: {
        slug: draftSlug,
        title: `Secret Draft ${runId}`,
        description: `Draft ${runId}`,
        rules: 'Draft rules.',
        status: CompetitionStatus.DRAFT,
        createdById: creatorId,
        ...makeDates(1),
      },
    });
    createdCompetitionIds.push(draft.id);

    const cancelled = await prisma.competition.create({
      data: {
        slug: cancelledSlug,
        title: `Cancelled Event ${runId}`,
        description: `Cancelled ${runId}`,
        rules: 'Cancelled rules.',
        status: CompetitionStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelledById: creatorId,
        cancellationReason: 'Internal test reason',
        createdById: creatorId,
        ...makeDates(1),
      },
    });
    createdCompetitionIds.push(cancelled.id);

    const archived = await prisma.competition.create({
      data: {
        slug: archivedSlug,
        title: `Archived Event ${runId}`,
        description: `Archived ${runId}`,
        rules: 'Archived rules.',
        status: CompetitionStatus.ARCHIVED,
        archivedAt: new Date(),
        createdById: creatorId,
        ...makeDates(1),
      },
    });
    createdCompetitionIds.push(archived.id);

    // 1. Listing shows only PUBLISHED competitions and hides DRAFT/CANCELLED/ARCHIVED
    const allRunMatches = await service.listPublicCompetitions({ search: runId, limit: 20 });
    assert.equal(allRunMatches.pagination.total, 3);
    assert.deepEqual(
      allRunMatches.competitions.map((c) => c.slug),
      [pubSlug3, pubSlug2, pubSlug1],
    );

    // 2. Category, skill, participationMode, and phase filters
    const byCategory = await service.listPublicCompetitions({
      search: runId,
      category: `pub-music-${runId}`,
    });
    assert.equal(byCategory.competitions.length, 1);
    assert.equal(byCategory.competitions[0].slug, pubSlug1);

    const bySkill = await service.listPublicCompetitions({
      search: runId,
      skill: `pub-ts-${runId}`,
    });
    assert.equal(bySkill.competitions.length, 2);

    const byMode = await service.listPublicCompetitions({
      search: runId,
      participationMode: CompetitionParticipationMode.TEAM,
    });
    assert.equal(byMode.competitions.length, 1);
    assert.equal(byMode.competitions[0].slug, pubSlug2);

    const regOpenAtDay6 = new Date(baseDate.getTime() + 6 * day);
    const byPhase = await service.listPublicCompetitions(
      { search: runId, phase: 'REGISTRATION_OPEN' },
      regOpenAtDay6,
    );
    assert.equal(byPhase.competitions.length, 2);
    assert.equal(
      byPhase.competitions.every((c) => c.phase === 'REGISTRATION_OPEN'),
      true,
    );

    // 3. Pagination works across pages
    const page1 = await service.listPublicCompetitions({ search: runId, page: 1, limit: 2 });
    const page2 = await service.listPublicCompetitions({ search: runId, page: 2, limit: 2 });
    assert.equal(page1.competitions.length, 2);
    assert.equal(page2.competitions.length, 1);
    assert.equal(page1.pagination.totalPages, 2);

    // 4. Public details API + 404 on hidden/unknown + no private metadata leaks
    const detailEnvelope = await controller.getPublicCompetitionBySlug(pubSlug1);
    assert.equal(detailEnvelope.success, true);
    const detail = detailEnvelope.data.competition;
    assert.equal(detail.slug, pubSlug1);
    assert.equal(detail.rules, 'Original vocals only.');
    assert.equal(detail.category?.slug, `pub-music-${runId}`);
    assert.equal(detail.eligibleSkills.length, 1);
    assert.equal(detail.bannerMedia?.id, bannerId);
    assert.equal('createdById' in detail, false);
    assert.equal('createdBy' in detail, false);
    assert.equal('publishedById' in detail, false);
    assert.equal('cancelledAt' in detail, false);
    assert.equal('cancellationReason' in detail, false);
    assert.equal('auditLogs' in detail, false);

    for (const hiddenSlug of [
      draftSlug,
      cancelledSlug,
      archivedSlug,
      `nonexistent-${runId}`,
      '!!',
    ]) {
      await assert.rejects(() => service.getPublicCompetitionBySlug(hiddenSlug), NotFoundException);
    }

    // 5. Public list includes COMPLETED alongside PUBLISHED with status field, still excluding DRAFT/CANCELLED/ARCHIVED
    const completedSlug = `pub-completed-${runId}`;
    const completedComp = await prisma.competition.create({
      data: {
        slug: completedSlug,
        title: `Completed Arena ${runId}`,
        description: 'Completed description',
        rules: 'Completed rules',
        status: CompetitionStatus.COMPLETED,
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        createdById: creatorId,
        publishedAt: new Date(baseDate.getTime() - day),
        ...makeDates(40),
      },
    });
    createdCompetitionIds.push(completedComp.id);

    const withCompleted = await service.listPublicCompetitions({ search: runId, limit: 20 });
    const returnedSlugs = withCompleted.competitions.map((c) => c.slug);
    assert.equal(returnedSlugs.includes(pubSlug1), true);
    assert.equal(returnedSlugs.includes(completedSlug), true);
    assert.equal(returnedSlugs.includes(draftSlug), false);
    assert.equal(returnedSlugs.includes(cancelledSlug), false);
    assert.equal(returnedSlugs.includes(archivedSlug), false);
    const completedItem = withCompleted.competitions.find((c) => c.slug === completedSlug);
    const publishedItem = withCompleted.competitions.find((c) => c.slug === pubSlug1);
    assert.equal(completedItem?.status, CompetitionStatus.COMPLETED);
    assert.equal(publishedItem?.status, CompetitionStatus.PUBLISHED);
  } finally {
    if (createdCompetitionIds.length > 0) {
      await prisma.competition.deleteMany({ where: { id: { in: createdCompetitionIds } } });
    }
    const skillIds = [skillVocalId, skillTsId].filter(Boolean);
    if (skillIds.length > 0) {
      await prisma.skill.deleteMany({ where: { id: { in: skillIds } } });
    }
    const catIds = [catMusicId, catCodeId].filter(Boolean);
    if (catIds.length > 0) {
      await prisma.talentCategory.deleteMany({ where: { id: { in: catIds } } });
    }
    if (bannerId) {
      await prisma.mediaAsset.deleteMany({ where: { id: bannerId } });
    }
    await prisma.user.deleteMany({ where: { id: creatorId } });
    await prisma.$disconnect();
  }
});
