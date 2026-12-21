import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionAuditAction,
  CompetitionSubmissionStatus,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  PrismaClient,
  ProfileVisibility,
  UserRole,
} from '@prisma/client';
import { MediaService } from '../dist/media/media.service.js';
import { resolvePermissionsForRoles } from '../dist/rbac/rbac.catalog.js';

function createTestMediaService(prisma) {
  const deletedProviderIds = [];
  const mediaService = new MediaService(
    prisma,
    { get: () => undefined },
    {
      deleteAsset: async ({ publicId }) => {
        deletedProviderIds.push(publicId);
      },
    },
  );
  return { mediaService, deletedProviderIds };
}

test('RBAC catalog includes competition:disqualify for ADMIN and SUPER_ADMIN only', () => {
  assert.equal(
    resolvePermissionsForRoles([UserRole.ADMIN]).includes('competition:disqualify'),
    true,
  );
  assert.equal(
    resolvePermissionsForRoles([UserRole.SUPER_ADMIN]).includes('competition:disqualify'),
    true,
  );
  assert.equal(
    resolvePermissionsForRoles([UserRole.TALENT]).includes('competition:disqualify'),
    false,
  );
  assert.equal(
    resolvePermissionsForRoles([UserRole.JUDGE]).includes('competition:disqualify'),
    false,
  );
});

test('MediaService fails closed when competitionSubmissionMedia delegate is missing', async () => {
  const asset = {
    id: 'asset_missing_delegate',
    ownerId: 'usr_missing_delegate',
    resourceType: MediaResourceType.IMAGE,
    category: MediaCategory.PORTFOLIO_PHOTO,
    provider: 'cloudinary',
    providerAssetId: 'pub_missing_delegate',
    status: MediaProcessingStatus.READY,
    deletedAt: null,
  };

  const brokenPrisma = {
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
        // competitionSubmissionMedia intentionally omitted
      }),
  };

  const { mediaService } = createTestMediaService(brokenPrisma);

  await assert.rejects(
    () => mediaService.deleteAsset({ id: 'usr_missing_delegate' }, asset.id),
    TypeError,
  );
  await assert.rejects(() => mediaService.deleteUnreferencedAssetById(asset.id), TypeError);
});

test('SQL migration logic converts non-null external_url and nullable summary safely', async () => {
  const prisma = new PrismaClient();
  await prisma.$connect();
  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`
        CREATE TEMP TABLE tmp_sub_conv (
          id TEXT PRIMARY KEY,
          title VARCHAR(160) NOT NULL,
          summary VARCHAR(2000),
          external_url VARCHAR(500),
          external_links JSONB NOT NULL DEFAULT '[]'
        ) ON COMMIT DROP
      `);
      await tx.$executeRawUnsafe(`
        INSERT INTO tmp_sub_conv (id, title, summary, external_url)
        VALUES
          ('row_with_url', 'Title One', NULL, 'https://example.com/legacy-entry'),
          ('row_no_url', 'Title Two', 'Existing summary', NULL)
      `);
      await tx.$executeRawUnsafe(`
        UPDATE tmp_sub_conv
        SET external_links = jsonb_build_array(external_url)
        WHERE external_url IS NOT NULL AND BTRIM(external_url) <> ''
      `);
      await tx.$executeRawUnsafe(`
        UPDATE tmp_sub_conv
        SET summary = COALESCE(NULLIF(LEFT(BTRIM(summary), 500), ''), LEFT(title, 500))
        WHERE summary IS NULL OR CHAR_LENGTH(summary) > 500
      `);
      return tx.$queryRawUnsafe(`SELECT id, summary, external_links FROM tmp_sub_conv ORDER BY id`);
    });

    assert.deepEqual(result, [
      {
        id: 'row_no_url',
        summary: 'Existing summary',
        external_links: [],
      },
      {
        id: 'row_with_url',
        summary: 'Title One',
        external_links: ['https://example.com/legacy-entry'],
      },
    ]);
  } finally {
    await prisma.$disconnect();
  }
});

test('PostgreSQL CompetitionSubmission schema, deletion trigger, content alignment, and MediaService concurrency', async () => {
  const prisma = new PrismaClient();
  await prisma.$connect();

  const { mediaService, deletedProviderIds } = createTestMediaService(prisma);

  const runId = crypto.randomBytes(4).toString('hex');
  const adminId = `sub_admin_${runId}`;
  const user1Id = `sub_u1_${runId}`;
  const comp1Id = `sub_c1_${runId}`;
  const comp2Id = `sub_c2_${runId}`;
  const reg1Id = `sub_r1_${runId}`;
  const reg2Id = `sub_r2_${runId}`;
  const asset1Id = `sub_a1_${runId}`;
  const asset1bId = `sub_a1b_${runId}`;
  const asset1cId = `sub_a1c_${runId}`;
  const assetConcId = `sub_aconc_${runId}`;
  const asset2Id = `sub_a2_${runId}`;
  const postId = `sub_post_${runId}`;
  const portfolioId = `sub_port_${runId}`;

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const timeline = {
    registrationStart: new Date(now - 5 * day),
    registrationEnd: new Date(now + 7 * day),
    competitionStart: new Date(now - 2 * day),
    submissionEnd: new Date(now + 14 * day),
    judgingStart: new Date(now + 15 * day),
    judgingEnd: new Date(now + 20 * day),
    competitionEnd: new Date(now + 21 * day),
  };

  try {
    await prisma.user.createMany({
      data: [
        {
          id: adminId,
          fullName: 'Submission Admin',
          email: `${adminId}@example.test`,
          passwordHash: 'hash_placeholder',
          role: UserRole.ADMIN,
          status: 'ACTIVE',
          emailVerified: true,
        },
        {
          id: user1Id,
          fullName: 'Submission Talent',
          email: `${user1Id}@example.test`,
          passwordHash: 'hash_placeholder',
          role: UserRole.TALENT,
          status: 'ACTIVE',
          emailVerified: true,
        },
      ],
    });

    await prisma.competition.createMany({
      data: [
        {
          id: comp1Id,
          slug: `sub-comp1-${runId}`,
          title: `Submission Comp 1 ${runId}`,
          description: 'Competition 1',
          rules: 'Rules 1',
          participationMode: CompetitionParticipationMode.BOTH,
          minTeamSize: 2,
          maxTeamSize: 4,
          status: CompetitionStatus.PUBLISHED,
          createdById: adminId,
          ...timeline,
        },
        {
          id: comp2Id,
          slug: `sub-comp2-${runId}`,
          title: `Submission Comp 2 ${runId}`,
          description: 'Competition 2',
          rules: 'Rules 2',
          participationMode: CompetitionParticipationMode.BOTH,
          minTeamSize: 2,
          maxTeamSize: 4,
          status: CompetitionStatus.PUBLISHED,
          createdById: adminId,
          ...timeline,
        },
      ],
    });

    await prisma.competitionRegistration.createMany({
      data: [
        {
          id: reg1Id,
          competitionId: comp1Id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: user1Id,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        {
          id: reg2Id,
          competitionId: comp2Id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: user1Id,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
      ],
    });

    await prisma.mediaAsset.createMany({
      data: [
        {
          id: asset1Id,
          ownerId: user1Id,
          resourceType: MediaResourceType.IMAGE,
          category: MediaCategory.PORTFOLIO_PHOTO,
          provider: 'cloudinary',
          providerAssetId: `talent-hunt/test/${asset1Id}`,
          secureUrl: `https://res.cloudinary.com/demo/image/upload/${asset1Id}.png`,
          mimeType: 'image/png',
          format: 'png',
          sizeBytes: 1024,
          status: MediaProcessingStatus.READY,
        },
        {
          id: asset2Id,
          ownerId: user1Id,
          resourceType: MediaResourceType.IMAGE,
          category: MediaCategory.GENERAL_TALENT,
          provider: 'cloudinary',
          providerAssetId: `talent-hunt/test/${asset2Id}`,
          secureUrl: `https://res.cloudinary.com/demo/image/upload/${asset2Id}.png`,
          mimeType: 'image/png',
          format: 'png',
          sizeBytes: 2048,
          status: MediaProcessingStatus.READY,
        },
      ],
    });

    // 1. Create valid submission with aligned content schema (multiple externalLinks + description)
    const submission = await prisma.competitionSubmission.create({
      data: {
        competitionId: comp1Id,
        registrationId: reg1Id,
        createdById: user1Id,
        status: CompetitionSubmissionStatus.DRAFT,
        title: 'First Draft',
        summary: 'Initial required summary',
        description: 'Longer project description',
        externalLinks: ['https://example.com/demo', 'https://github.com/example/repo'],
      },
    });
    assert.deepEqual(submission.externalLinks, [
      'https://example.com/demo',
      'https://github.com/example/repo',
    ]);

    // 1b. Only one submission per registration
    await assert.rejects(
      () =>
        prisma.competitionSubmission.create({
          data: {
            competitionId: comp1Id,
            registrationId: reg1Id,
            createdById: user1Id,
            title: 'Duplicate Registration Submission',
            summary: 'Duplicate summary',
          },
        }),
      (err) => err?.code === 'P2002',
    );

    // 1c. Required summary constraint (DB NOT NULL)
    await assert.rejects(
      () =>
        prisma.$executeRaw`
          INSERT INTO competition_submissions (id, competition_id, registration_id, created_by_id, title, summary, updated_at)
          VALUES (${`sub_null_sum_${runId}`}, ${comp2Id}, ${reg2Id}, ${user1Id}, 'No Summary', NULL, NOW())
        `,
      (err) => /null value in column "summary"|23502/i.test(String(err?.message ?? err)),
    );

    // 1d. external_links must be a JSON array
    await assert.rejects(
      () =>
        prisma.competitionSubmission.update({
          where: { id: submission.id },
          data: { externalLinks: { url: 'not-an-array' } },
        }),
      (err) =>
        /competition_submissions_external_links_array_chk/i.test(String(err?.message ?? err)),
    );

    // 2. Reject mismatched (registration_id, competition_id) via composite FK
    await assert.rejects(
      () =>
        prisma.competitionSubmission.create({
          data: {
            competitionId: comp1Id,
            registrationId: reg2Id, // belongs to comp2Id
            createdById: user1Id,
            title: 'Cross-Competition Mismatch',
            summary: 'Mismatch summary',
          },
        }),
      (err) => err?.code === 'P2003',
    );

    // 3. Attach submission media and reject duplicate (submission_id, media_asset_id)
    const submissionMedia = await prisma.competitionSubmissionMedia.create({
      data: {
        submissionId: submission.id,
        mediaAssetId: asset1Id,
        sortOrder: 0,
        caption: 'Primary artwork',
      },
    });

    await assert.rejects(
      () =>
        prisma.competitionSubmissionMedia.create({
          data: {
            submissionId: submission.id,
            mediaAssetId: asset1Id,
            sortOrder: 1,
          },
        }),
      (err) => err?.code === 'P2002',
    );

    // 4. MediaAsset deletion blocked when referenced by CompetitionSubmissionMedia
    await assert.rejects(
      () => prisma.mediaAsset.delete({ where: { id: asset1Id } }),
      (err) => err?.code === 'P2003' || /23001|RESTRICT/i.test(String(err?.message ?? err)),
    );
    await assert.rejects(
      () => mediaService.deleteAsset({ id: user1Id }, asset1Id),
      (err) => err instanceof ConflictException,
    );
    assert.equal(await mediaService.deleteUnreferencedAssetById(asset1Id), false);

    // 5. MediaAsset deletion succeeds once CompetitionSubmissionMedia reference is removed
    await prisma.competitionSubmissionMedia.delete({ where: { id: submissionMedia.id } });
    assert.equal(await mediaService.deleteUnreferencedAssetById(asset1Id), true);
    assert.equal(deletedProviderIds.includes(`talent-hunt/test/${asset1Id}`), true);

    await prisma.mediaAsset.create({
      data: {
        id: asset1bId,
        ownerId: user1Id,
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.PORTFOLIO_PHOTO,
        provider: 'cloudinary',
        providerAssetId: `talent-hunt/test/${asset1bId}`,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/${asset1bId}.png`,
        mimeType: 'image/png',
        format: 'png',
        sizeBytes: 1024,
        status: MediaProcessingStatus.READY,
      },
    });
    const deletedRes = await mediaService.deleteAsset({ id: user1Id }, asset1bId);
    assert.equal(deletedRes.deleted, true);

    // 6. CompetitionSubmissionVersion enforces unique (submission_id, version_number) & aligned fields
    await prisma.competitionSubmissionVersion.create({
      data: {
        submissionId: submission.id,
        versionNumber: 1,
        submittedByUserId: user1Id,
        title: 'First Submitted Version',
        summary: 'Version 1 summary',
        description: 'Version 1 description',
        externalLinksJson: ['https://example.com/v1'],
        mediaSnapshotJson: [{ mediaAssetId: asset1Id, sortOrder: 0 }],
      },
    });

    await assert.rejects(
      () =>
        prisma.competitionSubmissionVersion.create({
          data: {
            submissionId: submission.id,
            versionNumber: 1,
            submittedByUserId: user1Id,
            title: 'Duplicate Version 1',
            summary: 'Duplicate summary',
            externalLinksJson: [],
            mediaSnapshotJson: [],
          },
        }),
      (err) => err?.code === 'P2002',
    );

    // 7. CompetitionSubmissionVersion rejects version_number < 1
    await assert.rejects(
      () =>
        prisma.competitionSubmissionVersion.create({
          data: {
            submissionId: submission.id,
            versionNumber: 0,
            submittedByUserId: user1Id,
            title: 'Invalid Version 0',
            summary: 'Invalid summary',
            externalLinksJson: [],
            mediaSnapshotJson: [],
          },
        }),
      (err) => /competition_submission_versions_positive_chk/i.test(String(err?.message ?? err)),
    );

    // 8. CompetitionSubmissionMedia rejects sort_order < 0
    await prisma.mediaAsset.create({
      data: {
        id: asset1cId,
        ownerId: user1Id,
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.PORTFOLIO_PHOTO,
        provider: 'cloudinary',
        providerAssetId: `talent-hunt/test/${asset1cId}`,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/${asset1cId}.png`,
        mimeType: 'image/png',
        format: 'png',
        sizeBytes: 1024,
        status: MediaProcessingStatus.READY,
      },
    });

    await assert.rejects(
      () =>
        prisma.competitionSubmissionMedia.create({
          data: {
            submissionId: submission.id,
            mediaAssetId: asset1cId,
            sortOrder: -1,
          },
        }),
      (err) => /competition_submission_media_sort_order_chk/i.test(String(err?.message ?? err)),
    );

    // 9. CompetitionSubmission DISQUALIFIED requires non-null disqualified_at
    await assert.rejects(
      () =>
        prisma.competitionSubmission.update({
          where: { id: submission.id },
          data: {
            status: CompetitionSubmissionStatus.DISQUALIFIED,
            disqualifiedAt: null,
          },
        }),
      (err) => /competition_submissions_disqualified_at_chk/i.test(String(err?.message ?? err)),
    );

    const disqualified = await prisma.competitionSubmission.update({
      where: { id: submission.id },
      data: {
        status: CompetitionSubmissionStatus.DISQUALIFIED,
        disqualifiedById: adminId,
        disqualifiedAt: new Date(),
        disqualificationReason: 'Rule violation test',
      },
    });
    assert.equal(disqualified.status, CompetitionSubmissionStatus.DISQUALIFIED);

    const auditLog = await prisma.competitionSubmissionAuditLog.create({
      data: {
        submissionId: submission.id,
        actorUserId: adminId,
        action: CompetitionSubmissionAuditAction.DISQUALIFIED,
        previousStatus: CompetitionSubmissionStatus.DRAFT,
        newStatus: CompetitionSubmissionStatus.DISQUALIFIED,
        reason: 'Rule violation test',
      },
    });
    assert.equal(auditLog.action, CompetitionSubmissionAuditAction.DISQUALIFIED);

    // 10. Physical deletion of competition_submissions is blocked (direct SQL, Prisma delete, Prisma deleteMany)
    await assert.rejects(
      () => prisma.$executeRaw`DELETE FROM competition_submissions WHERE id = ${submission.id}`,
      (err) =>
        /Physical deletion of competition_submissions is prohibited/i.test(
          String(err?.message ?? err),
        ),
    );
    await assert.rejects(
      () => prisma.competitionSubmission.delete({ where: { id: submission.id } }),
      (err) =>
        /Physical deletion of competition_submissions is prohibited/i.test(
          String(err?.message ?? err),
        ),
    );
    await assert.rejects(
      () => prisma.competitionSubmission.deleteMany({ where: { id: submission.id } }),
      (err) =>
        /Physical deletion of competition_submissions is prohibited/i.test(
          String(err?.message ?? err),
        ),
    );

    // Verify submission, version, and audit history remain intact
    const preservedSub = await prisma.competitionSubmission.findUnique({
      where: { id: submission.id },
      include: { versions: true, auditLogs: true },
    });
    assert.ok(preservedSub);
    assert.equal(preservedSub.versions.length, 1);
    assert.equal(preservedSub.auditLogs.length, 1);

    // 11. Competition deletion restricted when submission exists
    await assert.rejects(
      () => prisma.competition.delete({ where: { id: comp1Id } }),
      (err) => err?.code === 'P2003' || /23001|RESTRICT/i.test(String(err?.message ?? err)),
    );

    // 12. Media deletion vs attachment concurrency (SELECT ... FOR UPDATE serialization)
    await prisma.mediaAsset.create({
      data: {
        id: assetConcId,
        ownerId: user1Id,
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.PORTFOLIO_PHOTO,
        provider: 'cloudinary',
        providerAssetId: `talent-hunt/test/${assetConcId}`,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/${assetConcId}.png`,
        mimeType: 'image/png',
        format: 'png',
        sizeBytes: 1024,
        status: MediaProcessingStatus.READY,
      },
    });

    const [delOutcome, attachOutcome] = await Promise.allSettled([
      mediaService.deleteAsset({ id: user1Id }, assetConcId),
      prisma.$transaction(async (tx) => {
        await mediaService.lockReadyAssetForAttachment(tx, assetConcId, [user1Id]);
        return tx.competitionSubmissionMedia.create({
          data: {
            submissionId: submission.id,
            mediaAssetId: assetConcId,
            sortOrder: 2,
          },
        });
      }),
    ]);

    const finalConcAsset = await prisma.mediaAsset.findUnique({ where: { id: assetConcId } });
    const finalConcRefs = await prisma.competitionSubmissionMedia.count({
      where: { mediaAssetId: assetConcId },
    });

    if (attachOutcome.status === 'fulfilled') {
      assert.equal(delOutcome.status, 'rejected');
      assert.ok(delOutcome.reason instanceof ConflictException);
      assert.equal(finalConcAsset?.status, MediaProcessingStatus.READY);
      assert.equal(finalConcRefs, 1);
    } else {
      assert.equal(delOutcome.status, 'fulfilled');
      assert.ok(attachOutcome.reason instanceof NotFoundException);
      assert.equal(finalConcAsset?.status, MediaProcessingStatus.DELETED);
      assert.equal(finalConcRefs, 0);
    }

    // 13. Existing PostMedia and PortfolioItem protections remain functional
    await prisma.post.create({
      data: {
        id: postId,
        authorId: user1Id,
        caption: 'Post protection check',
        visibility: ProfileVisibility.PUBLIC,
        mediaAttachments: {
          create: {
            mediaAssetId: asset2Id,
            sortOrder: 0,
          },
        },
      },
    });
    await assert.rejects(
      () => mediaService.deleteAsset({ id: user1Id }, asset2Id),
      (err) => err instanceof ConflictException,
    );
    assert.equal(await mediaService.deleteUnreferencedAssetById(asset2Id), false);

    await prisma.portfolioItem.create({
      data: {
        id: portfolioId,
        userId: user1Id,
        title: 'Portfolio protection check',
        mediaAssetId: asset1cId,
      },
    });
    await assert.rejects(
      () => mediaService.deleteAsset({ id: user1Id }, asset1cId),
      (err) => err instanceof ConflictException,
    );
    assert.equal(await mediaService.deleteUnreferencedAssetById(asset1cId), false);
  } finally {
    await prisma.portfolioItem.deleteMany({ where: { id: portfolioId } });
    await prisma.postMedia.deleteMany({ where: { postId } });
    await prisma.post.deleteMany({ where: { id: postId } });
    await prisma.$disconnect();
  }
});
