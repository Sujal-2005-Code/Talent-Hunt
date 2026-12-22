import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ConflictException } from '@nestjs/common';
import {
  AccountStatus,
  CompetitionParticipationMode,
  CompetitionStatus,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { MediaService } from '../dist/media/media.service.js';

test('MediaService.deleteAsset and deleteUnreferencedAssetById protect competition banner references', async () => {
  const asset = {
    id: 'asset_banner_1',
    ownerId: 'usr_1',
    resourceType: MediaResourceType.IMAGE,
    category: MediaCategory.GENERAL_TALENT,
    provider: 'cloudinary',
    providerAssetId: 'pub_banner_1',
    status: MediaProcessingStatus.READY,
  };

  const mockPrisma = {
    mediaAsset: {
      findUnique: async () => asset,
    },
    portfolioItem: { count: async () => 0 },
    achievement: { count: async () => 0 },
    postMedia: { count: async () => 0 },
    userProfile: { count: async () => 0 },
    competition: { count: async () => 1 },
    competitionSubmissionMedia: { count: async () => 0 },
    competitionSubmissionVersionMedia: { count: async () => 0 },
    $queryRaw: async () => [],
    $transaction: async (fn) => fn(mockPrisma),
  };

  const mediaService = new MediaService(
    mockPrisma,
    { get: () => undefined },
    { deleteAsset: async () => {} },
  );

  await assert.rejects(
    () => mediaService.deleteAsset({ id: 'usr_1', roles: [UserRole.TALENT] }, 'asset_banner_1'),
    ConflictException,
  );

  const deleted = await mediaService.deleteUnreferencedAssetById('asset_banner_1');
  assert.equal(deleted, false);
});

const envPath = path.resolve(process.cwd(), '.env');
const hasDbEnv =
  Boolean(process.env.DATABASE_URL) ||
  (fs.existsSync(envPath) && fs.readFileSync(envPath, 'utf8').includes('DATABASE_URL='));

test('PostgreSQL Competition schema, timeline/team CHECK constraints, and FK protections', async (t) => {
  if (!hasDbEnv) {
    t.skip('DATABASE_URL not configured');
    return;
  }

  const prisma = new PrismaClient();
  const runId = `comp_core_${Date.now()}`;
  const created = {
    competitionIds: [],
    skillIds: [],
    categoryIds: [],
    mediaIds: [],
    userIds: [],
  };

  const baseDates = () => {
    const t0 = Date.now() + 60_000;
    return {
      registrationStart: new Date(t0),
      registrationEnd: new Date(t0 + 3_600_000),
      competitionStart: new Date(t0 + 1_800_000),
      submissionEnd: new Date(t0 + 7_200_000),
      judgingStart: new Date(t0 + 7_200_000),
      judgingEnd: new Date(t0 + 10_800_000),
      competitionEnd: new Date(t0 + 10_800_000),
    };
  };

  try {
    await prisma.$connect();

    const user = await prisma.user.create({
      data: {
        fullName: 'Arena Creator',
        email: `${runId}@example.com`,
        passwordHash: '$argon2id$synthetic_test_hash',
        role: UserRole.ADMIN,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });
    created.userIds.push(user.id);

    const category = await prisma.talentCategory.create({
      data: {
        slug: `${runId}_cat`,
        name: `Test Category ${runId}`,
      },
    });
    created.categoryIds.push(category.id);

    const skill = await prisma.skill.create({
      data: {
        slug: `${runId}_skill`,
        name: `Test Skill ${runId}`,
        categoryId: category.id,
      },
    });
    created.skillIds.push(skill.id);

    const media = await prisma.mediaAsset.create({
      data: {
        ownerId: user.id,
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.GENERAL_TALENT,
        provider: 'cloudinary',
        providerAssetId: `${runId}_banner`,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/${runId}.jpg`,
        mimeType: 'image/jpeg',
        format: 'jpg',
        sizeBytes: 1024,
        status: MediaProcessingStatus.READY,
      },
    });
    created.mediaIds.push(media.id);

    // 1. Valid Competition + CompetitionEligibleSkill creation
    const dates = baseDates();
    const comp = await prisma.competition.create({
      data: {
        slug: `${runId}-slug`,
        title: 'Talent Hunt Vocal Open',
        description: 'Showcase your vocal performance.',
        rules: 'Original recordings only.',
        categoryId: category.id,
        bannerMediaId: media.id,
        participationMode: CompetitionParticipationMode.TEAM,
        minTeamSize: 2,
        maxTeamSize: 5,
        maxParticipants: 50,
        ...dates,
        status: CompetitionStatus.DRAFT,
        createdById: user.id,
        eligibleSkills: {
          create: [{ skillId: skill.id }],
        },
      },
      include: { eligibleSkills: true },
    });
    created.competitionIds.push(comp.id);
    assert.equal(comp.eligibleSkills.length, 1);

    // 2. Duplicate slug rejected
    await assert.rejects(() =>
      prisma.competition.create({
        data: {
          slug: `${runId}-slug`,
          title: 'Dup Slug',
          description: 'Desc',
          rules: 'Rules',
          ...dates,
          createdById: user.id,
        },
      }),
    );

    // 3. Invalid timelines rejected by PostgreSQL CHECK constraint
    const invalidTimelines = [
      { ...dates, registrationEnd: dates.registrationStart },
      { ...dates, competitionStart: new Date(dates.registrationStart.getTime() - 1000) },
      { ...dates, submissionEnd: new Date(dates.registrationEnd.getTime() - 1000) },
      { ...dates, judgingStart: new Date(dates.submissionEnd.getTime() - 1000) },
      { ...dates, judgingEnd: dates.judgingStart },
      { ...dates, competitionEnd: new Date(dates.judgingEnd.getTime() - 1000) },
    ];
    for (let i = 0; i < invalidTimelines.length; i++) {
      await assert.rejects(() =>
        prisma.competition.create({
          data: {
            slug: `${runId}-bad-time-${i}`,
            title: 'Bad Timeline',
            description: 'Desc',
            rules: 'Rules',
            ...invalidTimelines[i],
            createdById: user.id,
          },
        }),
      );
    }

    // 4. Invalid team sizes & maxParticipants rejected by PostgreSQL CHECK constraints
    await assert.rejects(() =>
      prisma.competition.create({
        data: {
          slug: `${runId}-bad-team-1`,
          title: 'Bad Team Size',
          description: 'Desc',
          rules: 'Rules',
          participationMode: CompetitionParticipationMode.INDIVIDUAL,
          minTeamSize: 1,
          maxTeamSize: 3,
          ...dates,
          createdById: user.id,
        },
      }),
    );
    await assert.rejects(() =>
      prisma.competition.create({
        data: {
          slug: `${runId}-bad-cap`,
          title: 'Bad Cap',
          description: 'Desc',
          rules: 'Rules',
          maxParticipants: 0,
          ...dates,
          createdById: user.id,
        },
      }),
    );

    // 5. Foreign-key & deletion protections
    // Referenced bannerMedia cannot be deleted (Restrict)
    await assert.rejects(() => prisma.mediaAsset.delete({ where: { id: media.id } }));

    // Referenced creator User cannot be deleted (Restrict)
    await assert.rejects(() => prisma.user.delete({ where: { id: user.id } }));

    // Deleting TalentCategory sets categoryId = null (SetNull)
    await prisma.talentCategory.delete({ where: { id: category.id } });
    created.categoryIds = created.categoryIds.filter((id) => id !== category.id);
    const afterCatDelete = await prisma.competition.findUnique({
      where: { id: comp.id },
      select: { categoryId: true },
    });
    assert.equal(afterCatDelete?.categoryId, null);

    // Deleting Skill cascades CompetitionEligibleSkill (Cascade) without deleting Competition
    await prisma.skill.delete({ where: { id: skill.id } });
    created.skillIds = created.skillIds.filter((id) => id !== skill.id);
    const remainingLinks = await prisma.competitionEligibleSkill.count({
      where: { competitionId: comp.id },
    });
    assert.equal(remainingLinks, 0);
    assert.ok(await prisma.competition.findUnique({ where: { id: comp.id } }));
  } finally {
    if (created.competitionIds.length > 0) {
      await prisma.competition.deleteMany({ where: { id: { in: created.competitionIds } } });
    }
    if (created.skillIds.length > 0) {
      await prisma.skill.deleteMany({ where: { id: { in: created.skillIds } } });
    }
    if (created.categoryIds.length > 0) {
      await prisma.talentCategory.deleteMany({ where: { id: { in: created.categoryIds } } });
    }
    if (created.mediaIds.length > 0) {
      await prisma.mediaAsset.deleteMany({ where: { id: { in: created.mediaIds } } });
    }
    if (created.userIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: created.userIds } } });
    }
    await prisma.$disconnect();
  }
});
