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
  CompetitionTeamMemberRole,
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  OnboardingProgressState,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { CompetitionEligibilityService } from '../dist/competitions/competition-eligibility.service.js';
import { CompetitionsSubmissionsController } from '../dist/competitions/competitions-submissions.controller.js';
import { CompetitionsSubmissionsService } from '../dist/competitions/competitions-submissions.service.js';
import { AttachSubmissionMediaDto } from '../dist/competitions/dto/attach-submission-media.dto.js';
import { MediaService } from '../dist/media/media.service.js';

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

  const dbName = `talent_hunt_test_617b3_${crypto.randomBytes(4).toString('hex')}`;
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

test('AttachSubmissionMediaDto validates asset IDs, captions, and rejects arbitrary URLs or > 10 items', async () => {
  const valid = await pipe.transform(
    {
      items: [
        { mediaAssetId: '  asset_valid_1234  ', caption: '  Live clip  ' },
        { mediaAssetId: 'asset_valid_5678' },
      ],
    },
    { type: 'body', metatype: AttachSubmissionMediaDto },
  );
  assert.equal(valid.items.length, 2);
  assert.equal(valid.items[0].mediaAssetId, 'asset_valid_1234');
  assert.equal(valid.items[0].caption, 'Live clip');

  // Arbitrary URL rejected
  await assert.rejects(() =>
    pipe.transform(
      { items: [{ mediaAssetId: 'https://evil.com/asset.png' }] },
      { type: 'body', metatype: AttachSubmissionMediaDto },
    ),
  );

  // Unknown field rejected
  await assert.rejects(() =>
    pipe.transform(
      { items: [{ mediaAssetId: 'asset_valid_1234', secureUrl: 'https://evil.com/x.png' }] },
      { type: 'body', metatype: AttachSubmissionMediaDto },
    ),
  );

  // > 10 items rejected
  await assert.rejects(() =>
    pipe.transform(
      {
        items: Array.from({ length: 11 }, (_, idx) => ({
          mediaAssetId: `asset_item_${idx}_1234`,
        })),
      },
      { type: 'body', metatype: AttachSubmissionMediaDto },
    ),
  );
});

test('Submission media attach, detach, authorization, and concurrency (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();
  const deletedRemoteAssets = [];

  try {
    const eligibilityService = new CompetitionEligibilityService(prisma);
    const mediaService = new MediaService(
      prisma,
      { get: () => undefined },
      {
        deleteAsset: async ({ publicId }) => {
          deletedRemoteAssets.push(publicId);
        },
      },
    );
    const service = new CompetitionsSubmissionsService(prisma, eligibilityService, mediaService);
    const controller = new CompetitionsSubmissionsController(service);

    const talentRole = await prisma.role.upsert({
      where: { name: UserRole.TALENT },
      update: {},
      create: { name: UserRole.TALENT, description: 'Talent role', isSystem: true },
    });

    const createTalent = async (id, username) => {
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
          talentProfile: { create: { onboardingStatus: OnboardingProgressState.COMPLETED } },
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

    const soloUser = await createTalent('u_solo', 'solo_media_user');
    const teamLeader = await createTalent('u_leader', 'team_leader_media');
    const teamMember = await createTalent('u_member', 'team_member_media');
    const teamInvited = await createTalent('u_invited', 'team_invited_media');
    const outsider = await createTalent('u_outsider', 'outsider_media');
    const wdUser = await createTalent('u_wd', 'wd_media');
    const dqUser = await createTalent('u_dq', 'dq_media');

    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const compOpen = await prisma.competition.create({
      data: {
        id: 'comp_media_open',
        slug: 'media-open-comp',
        title: 'Media Open Comp',
        description: 'Comp',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.BOTH,
        status: CompetitionStatus.PUBLISHED,
        createdById: soloUser.id,
        registrationStart: new Date(now - 5 * day),
        registrationEnd: new Date(now + 2 * day),
        competitionStart: new Date(now - 1 * day),
        submissionEnd: new Date(now + 5 * day),
        judgingStart: new Date(now + 6 * day),
        judgingEnd: new Date(now + 8 * day),
        competitionEnd: new Date(now + 9 * day),
      },
    });

    const compClosed = await prisma.competition.create({
      data: {
        id: 'comp_media_closed',
        slug: 'media-closed-comp',
        title: 'Media Closed Comp',
        description: 'Closed',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: soloUser.id,
        registrationStart: new Date(now - 10 * day),
        registrationEnd: new Date(now - 5 * day),
        competitionStart: new Date(now - 8 * day),
        submissionEnd: new Date(now - 1 * day),
        judgingStart: new Date(now + 1 * day),
        judgingEnd: new Date(now + 3 * day),
        competitionEnd: new Date(now + 4 * day),
      },
    });

    const makeAsset = async (
      id,
      ownerId,
      category = MediaCategory.PORTFOLIO_PHOTO,
      status = MediaProcessingStatus.READY,
      resourceType = MediaResourceType.IMAGE,
      deletedAt = null,
    ) =>
      prisma.mediaAsset.create({
        data: {
          id,
          ownerId,
          resourceType,
          category,
          provider: 'cloudinary',
          providerAssetId: `talent-hunt/test/${id}`,
          secureUrl: `https://res.cloudinary.com/demo/image/upload/${id}.png`,
          mimeType: resourceType === MediaResourceType.VIDEO ? 'video/mp4' : 'image/png',
          format: resourceType === MediaResourceType.VIDEO ? 'mp4' : 'png',
          sizeBytes: 1024,
          status,
          deletedAt,
        },
      });

    // Solo registration & draft
    const soloReg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_solo_m',
        competitionId: compOpen.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: soloUser.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const soloSub = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_solo_m',
        competitionId: compOpen.id,
        registrationId: soloReg.id,
        createdById: soloUser.id,
        status: CompetitionSubmissionStatus.DRAFT,
        title: 'Solo Entry',
        summary: 'Solo summary',
      },
    });

    // Team + members + registration + draft
    const team = await prisma.competitionTeam.create({
      data: {
        id: 'team_m',
        competitionId: compOpen.id,
        name: 'Media Team',
        normalizedName: 'media team',
        leaderId: teamLeader.id,
        status: CompetitionTeamStatus.REGISTERED,
        registeredAt: new Date(),
      },
    });
    await prisma.competitionTeamMember.createMany({
      data: [
        {
          id: 'tm_leader',
          teamId: team.id,
          competitionId: compOpen.id,
          userId: teamLeader.id,
          role: CompetitionTeamMemberRole.LEADER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        {
          id: 'tm_member',
          teamId: team.id,
          competitionId: compOpen.id,
          userId: teamMember.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        {
          id: 'tm_invited',
          teamId: team.id,
          competitionId: compOpen.id,
          userId: teamInvited.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.INVITED,
        },
      ],
    });
    const teamReg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_team_m',
        competitionId: compOpen.id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: team.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const teamSub = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_team_m',
        competitionId: compOpen.id,
        registrationId: teamReg.id,
        createdById: teamLeader.id,
        status: CompetitionSubmissionStatus.DRAFT,
        title: 'Team Entry',
        summary: 'Team summary',
      },
    });

    // Withdrawn, Disqualified, Closed registrations
    await prisma.competitionRegistration.createMany({
      data: [
        {
          id: 'reg_wd_m',
          competitionId: compOpen.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: wdUser.id,
          status: CompetitionRegistrationStatus.WITHDRAWN,
          withdrawnAt: new Date(),
        },
        {
          id: 'reg_dq_m',
          competitionId: compOpen.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: dqUser.id,
          status: CompetitionRegistrationStatus.DISQUALIFIED,
        },
      ],
    });
    const closedReg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_closed_m',
        competitionId: compClosed.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: soloUser.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    await prisma.competitionSubmission.create({
      data: {
        id: 'sub_closed_m',
        competitionId: compClosed.id,
        registrationId: closedReg.id,
        createdById: soloUser.id,
        status: CompetitionSubmissionStatus.DRAFT,
        title: 'Closed Entry',
        summary: 'Closed summary',
      },
    });

    // Create test assets
    await makeAsset('asset_solo_img1', soloUser.id, MediaCategory.PORTFOLIO_PHOTO);
    await makeAsset(
      'asset_solo_vid1',
      soloUser.id,
      MediaCategory.PORTFOLIO_VIDEO,
      MediaProcessingStatus.READY,
      MediaResourceType.VIDEO,
    );
    await makeAsset(
      'asset_solo_pend',
      soloUser.id,
      MediaCategory.PORTFOLIO_PHOTO,
      MediaProcessingStatus.PENDING_UPLOAD,
    );
    await makeAsset(
      'asset_solo_del',
      soloUser.id,
      MediaCategory.PORTFOLIO_PHOTO,
      MediaProcessingStatus.DELETED,
      MediaResourceType.IMAGE,
      new Date(),
    );
    await makeAsset('asset_solo_avatar', soloUser.id, MediaCategory.PROFILE_AVATAR);
    await makeAsset('asset_solo_cover', soloUser.id, MediaCategory.PROFILE_COVER);
    await makeAsset('asset_leader_art', teamLeader.id, MediaCategory.PORTFOLIO_ARTWORK);
    await makeAsset('asset_member_gen', teamMember.id, MediaCategory.GENERAL_TALENT);
    await makeAsset('asset_invited_img', teamInvited.id, MediaCategory.PORTFOLIO_PHOTO);
    await makeAsset('asset_outsider_img', outsider.id, MediaCategory.PORTFOLIO_PHOTO);
    await makeAsset('asset_wd_img123', wdUser.id, MediaCategory.PORTFOLIO_PHOTO);
    await makeAsset('asset_dq_img123', dqUser.id, MediaCategory.PORTFOLIO_PHOTO);

    // 1 & 2. Individual owner attaches permitted image & video
    const attachSolo = await controller.attachSubmissionMedia(soloUser, compOpen.slug, {
      items: [
        { mediaAssetId: 'asset_solo_img1', caption: 'Photo 1' },
        { mediaAssetId: 'asset_solo_vid1', caption: 'Video 1' },
      ],
    });
    assert.equal(attachSolo.data.submission.media.length, 2);
    assert.equal(attachSolo.data.submission.media[0].sortOrder, 0);
    assert.equal(attachSolo.data.submission.media[1].sortOrder, 1);

    // 19 & 20. Audit record created & MediaAsset unchanged
    const soloAudits = await prisma.competitionSubmissionAuditLog.findMany({
      where: { submissionId: soloSub.id },
    });
    assert.equal(soloAudits.length, 1);
    assert.equal(soloAudits[0].action, CompetitionSubmissionAuditAction.MEDIA_ATTACHED);
    const unchangedAsset = await prisma.mediaAsset.findUnique({ where: { id: 'asset_solo_img1' } });
    assert.equal(unchangedAsset?.status, MediaProcessingStatus.READY);

    // 3. Team accepted member attaches their own media
    const attachLeader = await service.attachSubmissionMedia(teamLeader, compOpen.slug, {
      items: [{ mediaAssetId: 'asset_leader_art' }],
    });
    assert.equal(attachLeader.submission.media.length, 1);
    const attachMember = await service.attachSubmissionMedia(teamMember, compOpen.slug, {
      items: [{ mediaAssetId: 'asset_member_gen' }],
    });
    assert.equal(attachMember.submission.media.length, 2);

    // 4. Invited / non-member cannot contribute media
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(teamInvited, compOpen.slug, {
          items: [{ mediaAssetId: 'asset_invited_img' }],
        }),
      NotFoundException,
    );
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(outsider, compOpen.slug, {
          items: [{ mediaAssetId: 'asset_outsider_img' }],
        }),
      NotFoundException,
    );

    // 5. Team member/leader cannot attach another member's media
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(teamLeader, compOpen.slug, {
          items: [{ mediaAssetId: 'asset_outsider_img' }],
        }),
      ForbiddenException,
    );

    // 6 & 23. Non-leader cannot perform leader-only submission management (detach / PATCH)
    const memberAttachmentId = attachMember.submission.media[1].id;
    await assert.rejects(
      () => controller.detachSubmissionMedia(teamMember, compOpen.slug, memberAttachmentId),
      ForbiddenException,
    );

    // 7, 8, 9, 10. Non-READY, deleted, PROFILE_AVATAR, PROFILE_COVER rejected
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(soloUser, compOpen.slug, {
          items: [{ mediaAssetId: 'asset_solo_pend' }],
        }),
      BadRequestException,
    );
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(soloUser, compOpen.slug, {
          items: [{ mediaAssetId: 'asset_solo_del' }],
        }),
      NotFoundException,
    );
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(soloUser, compOpen.slug, {
          items: [{ mediaAssetId: 'asset_solo_avatar' }],
        }),
      BadRequestException,
    );
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(soloUser, compOpen.slug, {
          items: [{ mediaAssetId: 'asset_solo_cover' }],
        }),
      BadRequestException,
    );

    // 12 & 13. Duplicate IDs in request and already-attached media rejected
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(soloUser, compOpen.slug, {
          items: [{ mediaAssetId: 'asset_solo_img1' }, { mediaAssetId: 'asset_solo_img1' }],
        }),
      BadRequestException,
    );
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(soloUser, compOpen.slug, {
          items: [{ mediaAssetId: 'asset_solo_img1' }],
        }),
      ConflictException,
    );

    // 14. Maximum 10 attachments enforced
    const extraAssetIds = [];
    for (let i = 0; i < 9; i += 1) {
      const id = `asset_solo_ext_${i}`;
      await makeAsset(id, soloUser.id, MediaCategory.PORTFOLIO_PHOTO);
      extraAssetIds.push(id);
    }
    // Currently soloSub has 2 attachments; attaching 8 reaches 10
    await service.attachSubmissionMedia(soloUser, compOpen.slug, {
      items: extraAssetIds.slice(0, 8).map((mediaAssetId) => ({ mediaAssetId })),
    });
    // Attaching 11th fails
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(soloUser, compOpen.slug, {
          items: [{ mediaAssetId: extraAssetIds[8] }],
        }),
      BadRequestException,
    );

    // 17 & 18. Outside submission window, withdrawn, disqualified rejected
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(soloUser, compClosed.slug, {
          items: [{ mediaAssetId: extraAssetIds[8] }],
        }),
      ConflictException,
    );
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(wdUser, compOpen.slug, {
          items: [{ mediaAssetId: 'asset_wd_img123' }],
        }),
      ConflictException,
    );
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(dqUser, compOpen.slug, {
          items: [{ mediaAssetId: 'asset_dq_img123' }],
        }),
      ForbiddenException,
    );

    // 21, 26, 27, 28, 29. Individual owner detaches attachment; sortOrder recompacted; MediaAsset & Cloudinary untouched
    const firstSoloAttachmentId = attachSolo.data.submission.media[0].id;
    const detachSolo = await controller.detachSubmissionMedia(
      soloUser,
      compOpen.slug,
      firstSoloAttachmentId,
    );
    assert.equal(detachSolo.data.submission.media.length, 9);
    assert.deepEqual(
      detachSolo.data.submission.media.map((m) => m.sortOrder),
      [0, 1, 2, 3, 4, 5, 6, 7, 8],
    );
    assert.equal(deletedRemoteAssets.length, 0);
    const stillReady = await prisma.mediaAsset.findUnique({ where: { id: 'asset_solo_img1' } });
    assert.equal(stillReady?.status, MediaProcessingStatus.READY);

    // 22. Team leader detaches attachment
    const detachTeam = await controller.detachSubmissionMedia(
      teamLeader,
      compOpen.slug,
      memberAttachmentId,
    );
    assert.equal(detachTeam.data.submission.media.length, 1);

    // 24 & 25. Non-owner cannot detach individual submission's media; foreign/invalid ID rejected
    const secondSoloAttachmentId = detachSolo.data.submission.media[0].id;
    await assert.rejects(
      () => controller.detachSubmissionMedia(outsider, compOpen.slug, secondSoloAttachmentId),
      NotFoundException,
    );
    await assert.rejects(
      () =>
        controller.detachSubmissionMedia(
          soloUser,
          compOpen.slug,
          detachTeam.data.submission.media[0].id,
        ),
      NotFoundException,
    );

    // 16. Non-DRAFT submission rejected
    await prisma.competitionSubmission.update({
      where: { id: soloSub.id },
      data: { status: CompetitionSubmissionStatus.SUBMITTED },
    });
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(soloUser, compOpen.slug, {
          items: [{ mediaAssetId: extraAssetIds[8] }],
        }),
      ConflictException,
    );
    await assert.rejects(
      () => controller.detachSubmissionMedia(soloUser, compOpen.slug, secondSoloAttachmentId),
      ConflictException,
    );

    // 30, 31, 32, 33. Concurrency tests on teamSub (currently has 1 attachment)
    const concAssets = [];
    for (let i = 0; i < 10; i += 1) {
      const id = `asset_conc_${i}_1234`;
      await makeAsset(id, teamLeader.id, MediaCategory.PORTFOLIO_PHOTO);
      concAssets.push(id);
    }

    // 31. Concurrent duplicate attachment of same asset
    const [dupA, dupB] = await Promise.allSettled([
      service.attachSubmissionMedia(teamLeader, compOpen.slug, {
        items: [{ mediaAssetId: concAssets[0] }],
      }),
      service.attachSubmissionMedia(teamLeader, compOpen.slug, {
        items: [{ mediaAssetId: concAssets[0] }],
      }),
    ]);
    assert.equal([dupA, dupB].filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal([dupA, dupB].filter((r) => r.status === 'rejected').length, 1);

    // 30. Concurrent attachment cannot exceed 10 total (teamSub currently has 2)
    const [capA, capB] = await Promise.allSettled([
      service.attachSubmissionMedia(teamLeader, compOpen.slug, {
        items: concAssets.slice(1, 7).map((mediaAssetId) => ({ mediaAssetId })), // +6 = 8
      }),
      service.attachSubmissionMedia(teamLeader, compOpen.slug, {
        items: concAssets.slice(7, 10).map((mediaAssetId) => ({ mediaAssetId })), // +3 = 11 if both ran
      }),
    ]);
    const finalTeamCount = await prisma.competitionSubmissionMedia.count({
      where: { submissionId: teamSub.id },
    });
    assert.ok(finalTeamCount <= 10);
    assert.equal([capA, capB].filter((r) => r.status === 'fulfilled').length, 1);

    // 33. MediaAsset deletion and attachment safely serialized
    const raceAssetId = 'asset_race_del_att_123';
    await makeAsset(raceAssetId, teamLeader.id, MediaCategory.PORTFOLIO_PHOTO);
    // Detach one from teamSub so there is room for 1 more
    const currentTeamMedia = await prisma.competitionSubmissionMedia.findMany({
      where: { submissionId: teamSub.id },
      orderBy: { sortOrder: 'asc' },
    });
    await service.detachSubmissionMedia(teamLeader, compOpen.slug, currentTeamMedia[0].id);

    const [delOutcome, attOutcome] = await Promise.allSettled([
      mediaService.deleteAsset(teamLeader, raceAssetId),
      service.attachSubmissionMedia(teamLeader, compOpen.slug, {
        items: [{ mediaAssetId: raceAssetId }],
      }),
    ]);
    const raceAssetFinal = await prisma.mediaAsset.findUnique({ where: { id: raceAssetId } });
    const raceRefs = await prisma.competitionSubmissionMedia.count({
      where: { mediaAssetId: raceAssetId },
    });
    if (attOutcome.status === 'fulfilled') {
      assert.equal(delOutcome.status, 'rejected');
      assert.ok(delOutcome.reason instanceof ConflictException);
      assert.equal(raceAssetFinal?.status, MediaProcessingStatus.READY);
      assert.equal(raceRefs, 1);
    } else {
      assert.equal(delOutcome.status, 'fulfilled');
      assert.equal(raceAssetFinal?.status, MediaProcessingStatus.DELETED);
      assert.equal(raceRefs, 0);
    }
  } finally {
    await cleanup();
  }
});
