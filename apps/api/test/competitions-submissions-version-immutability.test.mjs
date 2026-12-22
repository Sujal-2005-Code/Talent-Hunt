import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  AccountStatus,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionStatus,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { MediaService } from '../dist/media/media.service.js';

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

  const dbName = `talent_hunt_test_617c1_${crypto.randomBytes(4).toString('hex')}`;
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

test('MediaService fails closed when competitionSubmissionVersionMedia delegate is missing or query fails', async () => {
  const asset = {
    id: 'asset_missing_ver_del',
    ownerId: 'usr_missing_ver_del',
    resourceType: MediaResourceType.IMAGE,
    category: MediaCategory.PORTFOLIO_PHOTO,
    provider: 'cloudinary',
    providerAssetId: 'pub_missing_ver_del',
    status: MediaProcessingStatus.READY,
    deletedAt: null,
  };

  const makeMockPrisma = (versionMediaDelegate) => ({
    $transaction: async (fn) =>
      fn({
        $queryRaw: async () => [{ id: asset.id }],
        mediaAsset: {
          findUnique: async () => asset,
          update: async () => asset,
        },
        portfolioItem: { count: async () => 0 },
        achievement: { count: async () => 0 },
        postMedia: { count: async () => 0 },
        competition: { count: async () => 0 },
        userProfile: { count: async () => 0 },
        competitionSubmissionMedia: { count: async () => 0 },
        ...(versionMediaDelegate
          ? { competitionSubmissionVersionMedia: versionMediaDelegate }
          : {}),
      }),
  });

  const missingService = new MediaService(
    makeMockPrisma(undefined),
    { get: () => undefined },
    { deleteAsset: async () => {} },
  );
  await assert.rejects(
    () => missingService.deleteAsset({ id: 'usr_missing_ver_del' }, asset.id),
    TypeError,
  );
  await assert.rejects(() => missingService.deleteUnreferencedAssetById(asset.id), TypeError);

  const failingService = new MediaService(
    makeMockPrisma({
      count: async () => {
        throw new Error('DB query failed');
      },
    }),
    { get: () => undefined },
    { deleteAsset: async () => {} },
  );
  await assert.rejects(
    () => failingService.deleteAsset({ id: 'usr_missing_ver_del' }, asset.id),
    /DB query failed/,
  );
  await assert.rejects(
    () => failingService.deleteUnreferencedAssetById(asset.id),
    /DB query failed/,
  );
});

test('CompetitionSubmissionVersion immutability and historical media protection (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();
  const deletedRemoteAssets = [];

  try {
    const mediaService = new MediaService(
      prisma,
      { get: () => undefined },
      {
        deleteAsset: async ({ publicId }) => {
          deletedRemoteAssets.push(publicId);
        },
      },
    );

    const user = await prisma.user.create({
      data: {
        id: 'u_ver_1',
        fullName: 'Version User',
        email: 'ver_user@example.test',
        passwordHash: 'hash_placeholder',
        role: UserRole.TALENT,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });

    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const comp = await prisma.competition.create({
      data: {
        id: 'comp_ver_1',
        slug: 'ver-comp-1',
        title: 'Version Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: user.id,
        registrationStart: new Date(now - 5 * day),
        registrationEnd: new Date(now + 2 * day),
        competitionStart: new Date(now - 1 * day),
        submissionEnd: new Date(now + 5 * day),
        judgingStart: new Date(now + 6 * day),
        judgingEnd: new Date(now + 8 * day),
        competitionEnd: new Date(now + 9 * day),
      },
    });

    const reg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_ver_1',
        competitionId: comp.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: user.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });

    const submission = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_ver_1',
        competitionId: comp.id,
        registrationId: reg.id,
        createdById: user.id,
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Versioned Title',
        summary: 'Versioned Summary',
        currentVersion: 1,
        submittedById: user.id,
        submittedAt: new Date(),
      },
    });

    const makeAsset = (id) =>
      prisma.mediaAsset.create({
        data: {
          id,
          ownerId: user.id,
          resourceType: MediaResourceType.IMAGE,
          category: MediaCategory.PORTFOLIO_PHOTO,
          provider: 'cloudinary',
          providerAssetId: `talent-hunt/test/${id}`,
          secureUrl: `https://res.cloudinary.com/demo/image/upload/${id}.png`,
          mimeType: 'image/png',
          format: 'png',
          sizeBytes: 1024,
          status: MediaProcessingStatus.READY,
        },
      });

    await makeAsset('asset_hist_1');
    await makeAsset('asset_unref_1');
    await makeAsset('asset_unref_2');

    // Attach to current submission media, then snapshot into version + version_media
    const currentJoin = await prisma.competitionSubmissionMedia.create({
      data: {
        submissionId: submission.id,
        mediaAssetId: 'asset_hist_1',
        sortOrder: 0,
      },
    });

    const version = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_1',
        submissionId: submission.id,
        versionNumber: 1,
        submittedByUserId: user.id,
        title: 'Versioned Title',
        summary: 'Versioned Summary',
        externalLinksJson: [],
        mediaSnapshotJson: [{ mediaAssetId: 'asset_hist_1', sortOrder: 0 }],
      },
    });

    // 1. Version-media reference creation
    const verMedia = await prisma.competitionSubmissionVersionMedia.create({
      data: {
        versionId: version.id,
        mediaAssetId: 'asset_hist_1',
        sortOrder: 0,
      },
    });
    assert.equal(verMedia.versionId, version.id);

    // 2. Unique (versionId, mediaAssetId) enforcement
    await assert.rejects(
      () =>
        prisma.competitionSubmissionVersionMedia.create({
          data: {
            versionId: version.id,
            mediaAssetId: 'asset_hist_1',
            sortOrder: 1,
          },
        }),
      (err) => err?.code === 'P2002',
    );

    // 3. Non-negative sort order
    await assert.rejects(
      () =>
        prisma.competitionSubmissionVersionMedia.create({
          data: {
            versionId: version.id,
            mediaAssetId: 'asset_unref_1',
            sortOrder: -1,
          },
        }),
      (err) =>
        /competition_submission_version_media_sort_order_chk/i.test(String(err?.message ?? err)),
    );

    // 4. Foreign key enforcement
    await assert.rejects(
      () =>
        prisma.competitionSubmissionVersionMedia.create({
          data: {
            versionId: 'nonexistent_ver',
            mediaAssetId: 'asset_unref_1',
            sortOrder: 0,
          },
        }),
      (err) => err?.code === 'P2003',
    );
    await assert.rejects(
      () =>
        prisma.competitionSubmissionVersionMedia.create({
          data: {
            versionId: version.id,
            mediaAssetId: 'nonexistent_asset',
            sortOrder: 0,
          },
        }),
      (err) => err?.code === 'P2003',
    );

    // 5. Direct SQL UPDATE/DELETE rejection on competition_submission_versions
    await assert.rejects(
      () =>
        prisma.$executeRaw`UPDATE competition_submission_versions SET title = 'Tampered' WHERE id = ${version.id}`,
      (err) => /immutable/i.test(String(err?.message ?? err)),
    );
    await assert.rejects(
      () =>
        prisma.$executeRaw`DELETE FROM competition_submission_versions WHERE id = ${version.id}`,
      (err) => /immutable|23001|RESTRICT/i.test(String(err?.message ?? err)),
    );

    // 6. Direct SQL UPDATE/DELETE rejection on competition_submission_version_media
    await assert.rejects(
      () =>
        prisma.$executeRaw`UPDATE competition_submission_version_media SET sort_order = 5 WHERE id = ${verMedia.id}`,
      (err) => /immutable/i.test(String(err?.message ?? err)),
    );
    await assert.rejects(
      () =>
        prisma.$executeRaw`DELETE FROM competition_submission_version_media WHERE id = ${verMedia.id}`,
      (err) => /immutable/i.test(String(err?.message ?? err)),
    );

    // 7. Prisma update/delete rejection
    await assert.rejects(
      () =>
        prisma.competitionSubmissionVersion.update({
          where: { id: version.id },
          data: { title: 'Prisma Tamper' },
        }),
      (err) => /immutable/i.test(String(err?.message ?? err)),
    );
    await assert.rejects(
      () => prisma.competitionSubmissionVersion.delete({ where: { id: version.id } }),
      (err) => /immutable|23001|RESTRICT/i.test(String(err?.message ?? err)),
    );
    await assert.rejects(
      () =>
        prisma.competitionSubmissionVersionMedia.update({
          where: { id: verMedia.id },
          data: { sortOrder: 2 },
        }),
      (err) => /immutable/i.test(String(err?.message ?? err)),
    );
    await assert.rejects(
      () => prisma.competitionSubmissionVersionMedia.deleteMany({ where: { id: verMedia.id } }),
      (err) => /immutable/i.test(String(err?.message ?? err)),
    );

    // 8. Parent submission deletion blocked (cascade cannot bypass immutability)
    await assert.rejects(
      () => prisma.competitionSubmission.delete({ where: { id: submission.id } }),
      (err) =>
        /Physical deletion of competition_submissions is prohibited/i.test(
          String(err?.message ?? err),
        ),
    );

    // 9. Direct MediaAsset deletion blocked by ON DELETE RESTRICT
    await assert.rejects(
      () => prisma.mediaAsset.delete({ where: { id: 'asset_hist_1' } }),
      (err) => err?.code === 'P2003' || /23001|RESTRICT/i.test(String(err?.message ?? err)),
    );

    // 10 & 11. MediaService blocks deletion while referenced by version media
    await assert.rejects(
      () => mediaService.deleteAsset({ id: user.id }, 'asset_hist_1'),
      ConflictException,
    );
    assert.equal(await mediaService.deleteUnreferencedAssetById('asset_hist_1'), false);

    // 12. Remove current CompetitionSubmissionMedia association (simulating post-reopen detach); historical protection MUST remain active
    await prisma.competitionSubmissionMedia.delete({ where: { id: currentJoin.id } });
    await assert.rejects(
      () => mediaService.deleteAsset({ id: user.id }, 'asset_hist_1'),
      ConflictException,
    );
    assert.equal(await mediaService.deleteUnreferencedAssetById('asset_hist_1'), false);

    // 13. Existing media deletion behaviour unchanged for unreferenced assets
    const delUnref1 = await mediaService.deleteAsset({ id: user.id }, 'asset_unref_1');
    assert.equal(delUnref1.deleted, true);
    assert.equal(await mediaService.deleteUnreferencedAssetById('asset_unref_2'), true);
    assert.equal(deletedRemoteAssets.length, 2);

    // 15. Concurrency between historical version-media creation and media deletion
    await makeAsset('asset_race_ver_1');
    const [delRace, verMediaRace] = await Promise.allSettled([
      mediaService.deleteAsset({ id: user.id }, 'asset_race_ver_1'),
      prisma.$transaction(async (tx) => {
        await mediaService.lockReadyAssetForAttachment(tx, 'asset_race_ver_1', [user.id]);
        return tx.competitionSubmissionVersionMedia.create({
          data: {
            versionId: version.id,
            mediaAssetId: 'asset_race_ver_1',
            sortOrder: 1,
          },
        });
      }),
    ]);

    const finalRaceAsset = await prisma.mediaAsset.findUnique({
      where: { id: 'asset_race_ver_1' },
    });
    const finalRaceRefs = await prisma.competitionSubmissionVersionMedia.count({
      where: { mediaAssetId: 'asset_race_ver_1' },
    });

    if (verMediaRace.status === 'fulfilled') {
      assert.equal(delRace.status, 'rejected');
      assert.ok(delRace.reason instanceof ConflictException);
      assert.equal(finalRaceAsset?.status, MediaProcessingStatus.READY);
      assert.equal(finalRaceRefs, 1);
    } else {
      assert.equal(delRace.status, 'fulfilled');
      assert.ok(verMediaRace.reason instanceof NotFoundException);
      assert.equal(finalRaceAsset?.status, MediaProcessingStatus.DELETED);
      assert.equal(finalRaceRefs, 0);
    }
  } finally {
    await cleanup();
  }
});
