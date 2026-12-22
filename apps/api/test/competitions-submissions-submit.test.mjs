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
import { CompetitionsAdminService } from '../dist/competitions/competitions-admin.service.js';
import { CompetitionsSubmissionsController } from '../dist/competitions/competitions-submissions.controller.js';
import { CompetitionsSubmissionsService } from '../dist/competitions/competitions-submissions.service.js';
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

  const dbName = `talent_hunt_test_617c2_${crypto.randomBytes(4).toString('hex')}`;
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

test('Competition submission finalization, snapshots, validation, concurrency, and races (isolated PostgreSQL)', async () => {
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
    const adminService = new CompetitionsAdminService(prisma);

    const talentRole = await prisma.role.upsert({
      where: { name: UserRole.TALENT },
      update: {},
      create: { name: UserRole.TALENT, description: 'Talent role', isSystem: true },
    });
    const adminRole = await prisma.role.upsert({
      where: { name: UserRole.ADMIN },
      update: {},
      create: { name: UserRole.ADMIN, description: 'Admin role', isSystem: true },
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

    const adminUser = await prisma.user.create({
      data: {
        id: 'u_sub_admin',
        fullName: 'Sub Admin',
        email: 'sub_admin@example.test',
        passwordHash: 'hash_placeholder',
        role: UserRole.ADMIN,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        userRoles: { create: { roleId: adminRole.id } },
      },
    });
    const adminAuth = {
      id: adminUser.id,
      email: adminUser.email,
      fullName: adminUser.fullName,
      roles: [UserRole.ADMIN],
      permissions: ['competition:manage', 'competition:manage_all'],
    };

    const soloUser = await createTalent('u_fin_solo', 'fin_solo');
    const soloUser2 = await createTalent('u_fin_solo2', 'fin_solo2');
    const teamLeader = await createTalent('u_fin_leader', 'fin_leader');
    const teamMember = await createTalent('u_fin_member', 'fin_member');
    const departedMember = await createTalent('u_fin_departed', 'fin_departed');

    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const fixedNow = new Date(now);

    const comp = await prisma.competition.create({
      data: {
        id: 'comp_fin_1',
        slug: 'fin-comp-1',
        title: 'Finalization Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.BOTH,
        minTeamSize: 2,
        maxTeamSize: 5,
        status: CompetitionStatus.PUBLISHED,
        createdById: adminUser.id,
        registrationStart: new Date(now - 5 * day),
        registrationEnd: new Date(now + 2 * day),
        competitionStart: new Date(now - 1 * day),
        submissionEnd: new Date(now + 5 * day),
        judgingStart: new Date(now + 6 * day),
        judgingEnd: new Date(now + 8 * day),
        competitionEnd: new Date(now + 9 * day),
      },
    });

    const compCancelRace = await prisma.competition.create({
      data: {
        id: 'comp_fin_cancel',
        slug: 'fin-comp-cancel',
        title: 'Cancel Race Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: adminUser.id,
        registrationStart: new Date(now - 5 * day),
        registrationEnd: new Date(now + 2 * day),
        competitionStart: new Date(now - 1 * day),
        submissionEnd: new Date(now + 5 * day),
        judgingStart: new Date(now + 6 * day),
        judgingEnd: new Date(now + 8 * day),
        competitionEnd: new Date(now + 9 * day),
      },
    });

    const makeAsset = (
      id,
      ownerId,
      category = MediaCategory.PORTFOLIO_PHOTO,
      status = MediaProcessingStatus.READY,
    ) =>
      prisma.mediaAsset.create({
        data: {
          id,
          ownerId,
          resourceType: MediaResourceType.IMAGE,
          category,
          provider: 'cloudinary',
          providerAssetId: `talent-hunt/test/${id}`,
          secureUrl: `https://res.cloudinary.com/demo/image/upload/${id}.png`,
          mimeType: 'image/png',
          format: 'png',
          sizeBytes: 1024,
          status,
        },
      });

    // Missing draft rejected
    const soloReg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_fin_solo',
        competitionId: comp.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: soloUser.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });

    await assert.rejects(() => controller.submitDraft(soloUser, comp.slug), NotFoundException);

    // Create 10 assets & 5 HTTPS links for boundary test on soloUser
    const soloAssetIds = [];
    for (let i = 0; i < 10; i += 1) {
      const id = `asset_fin_s_${i}`;
      await makeAsset(id, soloUser.id);
      soloAssetIds.push(id);
    }

    const soloSub = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_fin_solo',
        competitionId: comp.id,
        registrationId: soloReg.id,
        createdById: soloUser.id,
        status: CompetitionSubmissionStatus.DRAFT,
        title: 'Solo Final Entry',
        summary: 'Complete acoustic performance',
        description: 'Recorded with 10 gallery photos.',
        externalLinks: [
          'https://example.com/1',
          'https://example.com/2',
          'https://example.com/3',
          'https://example.com/4',
          'https://example.com/5',
        ],
      },
    });

    await prisma.competitionSubmissionMedia.createMany({
      data: soloAssetIds.map((mediaAssetId, idx) => ({
        submissionId: soloSub.id,
        mediaAssetId,
        sortOrder: idx,
        caption: `Caption ${idx}`,
      })),
    });

    // Before competitionStart & exact submissionEnd rejected
    await assert.rejects(
      () => service.submitDraft(soloUser, comp.slug, new Date(comp.competitionStart.getTime() - 1)),
      ConflictException,
    );
    await assert.rejects(
      () => service.submitDraft(soloUser, comp.slug, comp.submissionEnd),
      ConflictException,
    );

    // Successful individual submission with 10 attachments & 5 links
    const soloSubmitRes = await controller.submitDraft(soloUser, comp.slug);
    assert.equal(soloSubmitRes.success, true);
    assert.equal(soloSubmitRes.data.submission.status, CompetitionSubmissionStatus.SUBMITTED);
    assert.equal(soloSubmitRes.data.submission.currentVersion, 1);
    assert.equal(soloSubmitRes.data.submission.lockedAt, null);
    assert.equal(soloSubmitRes.data.version.versionNumber, 1);
    assert.equal(soloSubmitRes.data.version.mediaSnapshot.length, 10);
    assert.deepEqual(
      soloSubmitRes.data.version.mediaSnapshot.map((m) => m.sortOrder),
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    );
    assert.equal(soloSubmitRes.data.version.externalLinks.length, 5);

    const verMediaCount = await prisma.competitionSubmissionVersionMedia.count({
      where: { versionId: soloSubmitRes.data.version.id },
    });
    assert.equal(verMediaCount, 10);

    const submitAudits = await prisma.competitionSubmissionAuditLog.findMany({
      where: { submissionId: soloSub.id, action: CompetitionSubmissionAuditAction.SUBMITTED },
    });
    assert.equal(submitAudits.length, 1);

    // Duplicate submission / retry rejected with 409; GET returns finalized state
    await assert.rejects(() => controller.submitDraft(soloUser, comp.slug), ConflictException);
    const getAfterSubmit = await controller.getSubmission(soloUser, comp.slug);
    assert.equal(getAfterSubmit.data.submission.status, CompetitionSubmissionStatus.SUBMITTED);
    assert.equal(getAfterSubmit.data.submission.currentVersion, 1);

    // Historical protection remains active even if current join row is removed
    await prisma.competitionSubmissionMedia.deleteMany({
      where: { submissionId: soloSub.id, mediaAssetId: soloAssetIds[0] },
    });
    await assert.rejects(
      () => mediaService.deleteAsset(soloUser, soloAssetIds[0]),
      ConflictException,
    );
    assert.equal(await mediaService.deleteUnreferencedAssetById(soloAssetIds[0]), false);

    // Version immutability remains intact
    await assert.rejects(
      () =>
        prisma.competitionSubmissionVersion.update({
          where: { id: soloSubmitRes.data.version.id },
          data: { title: 'Tamper' },
        }),
      (err) => /immutable/i.test(String(err?.message ?? err)),
    );

    // Version number increments on subsequent submission (simulating post-reopen DRAFT)
    await prisma.competitionSubmission.update({
      where: { id: soloSub.id },
      data: { status: CompetitionSubmissionStatus.DRAFT },
    });
    const v2Res = await controller.submitDraft(soloUser, comp.slug);
    assert.equal(v2Res.data.version.versionNumber, 2);
    assert.equal(v2Res.data.submission.currentVersion, 2);

    // Concurrent submissions for soloUser2
    const solo2Reg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_fin_solo2',
        competitionId: comp.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: soloUser2.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const solo2Sub = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_fin_solo2',
        competitionId: comp.id,
        registrationId: solo2Reg.id,
        createdById: soloUser2.id,
        status: CompetitionSubmissionStatus.DRAFT,
        title: 'Concurrent Solo',
        summary: 'Concurrent summary',
      },
    });
    const [conc1, conc2] = await Promise.allSettled([
      service.submitDraft(soloUser2, comp.slug, fixedNow),
      service.submitDraft(soloUser2, comp.slug, fixedNow),
    ]);
    assert.equal([conc1, conc2].filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal([conc1, conc2].filter((r) => r.status === 'rejected').length, 1);
    assert.equal(
      await prisma.competitionSubmissionVersion.count({ where: { submissionId: solo2Sub.id } }),
      1,
    );
    assert.equal(
      await prisma.competitionSubmissionAuditLog.count({
        where: { submissionId: solo2Sub.id, action: CompetitionSubmissionAuditAction.SUBMITTED },
      }),
      1,
    );

    // Stored content & media validation checks (invalid title, links, >5 links, >10 media, non-READY, wrong owner)
    const badReg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_fin_bad',
        competitionId: compCancelRace.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: soloUser.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const badSub = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_fin_bad',
        competitionId: compCancelRace.id,
        registrationId: badReg.id,
        createdById: soloUser.id,
        status: CompetitionSubmissionStatus.DRAFT,
        title: '   ',
        summary: 'Valid summary',
      },
    });
    await assert.rejects(
      () => service.submitDraft(soloUser, compCancelRace.slug, fixedNow),
      BadRequestException,
    );

    await prisma.competitionSubmission.update({
      where: { id: badSub.id },
      data: {
        title: 'Valid Title',
        externalLinks: ['http://insecure.example.com'],
      },
    });
    await assert.rejects(
      () => service.submitDraft(soloUser, compCancelRace.slug, fixedNow),
      BadRequestException,
    );

    await prisma.competitionSubmission.update({
      where: { id: badSub.id },
      data: {
        externalLinks: [
          'https://a.example',
          'https://b.example',
          'https://c.example',
          'https://d.example',
          'https://e.example',
          'https://f.example',
        ],
      },
    });
    await assert.rejects(
      () => service.submitDraft(soloUser, compCancelRace.slug, fixedNow),
      BadRequestException,
    );

    // Non-READY / wrong-owner media rejected and transaction rolls back cleanly
    await prisma.competitionSubmission.update({
      where: { id: badSub.id },
      data: { externalLinks: [] },
    });
    await makeAsset(
      'asset_fin_pending',
      soloUser.id,
      MediaCategory.PORTFOLIO_PHOTO,
      MediaProcessingStatus.PENDING_UPLOAD,
    );
    const badJoin = await prisma.competitionSubmissionMedia.create({
      data: { submissionId: badSub.id, mediaAssetId: 'asset_fin_pending', sortOrder: 0 },
    });
    await assert.rejects(
      () => service.submitDraft(soloUser, compCancelRace.slug, fixedNow),
      BadRequestException,
    );
    assert.equal(
      await prisma.competitionSubmissionVersion.count({ where: { submissionId: badSub.id } }),
      0,
    );
    await prisma.competitionSubmissionMedia.delete({ where: { id: badJoin.id } });

    // > 10 media rejected
    const elevenAssets = [];
    for (let i = 0; i < 11; i += 1) {
      const id = `asset_fin_11_${i}`;
      await makeAsset(id, soloUser.id);
      elevenAssets.push(id);
    }
    await prisma.competitionSubmissionMedia.createMany({
      data: elevenAssets.map((mediaAssetId, idx) => ({
        submissionId: badSub.id,
        mediaAssetId,
        sortOrder: idx,
      })),
    });
    await assert.rejects(
      () => service.submitDraft(soloUser, compCancelRace.slug, fixedNow),
      BadRequestException,
    );
    await prisma.competitionSubmissionMedia.deleteMany({ where: { submissionId: badSub.id } });

    // Wrong media owner rejected
    await makeAsset('asset_fin_other_owner', soloUser2.id);
    await prisma.competitionSubmissionMedia.create({
      data: { submissionId: badSub.id, mediaAssetId: 'asset_fin_other_owner', sortOrder: 0 },
    });
    await assert.rejects(
      () => service.submitDraft(soloUser, compCancelRace.slug, fixedNow),
      ForbiddenException,
    );
    await prisma.competitionSubmissionMedia.deleteMany({ where: { submissionId: badSub.id } });

    // Competition cancellation vs finalization race
    const [cancelOutcome, submitCancelOutcome] = await Promise.allSettled([
      adminService.cancelCompetition(adminAuth, compCancelRace.id, { reason: 'Cancelled' }),
      service.submitDraft(soloUser, compCancelRace.slug, fixedNow),
    ]);
    assert.equal(cancelOutcome.status, 'fulfilled');
    if (submitCancelOutcome.status === 'fulfilled') {
      const subAfter = await prisma.competitionSubmission.findUnique({ where: { id: badSub.id } });
      assert.equal(subAfter?.status, CompetitionSubmissionStatus.SUBMITTED);
    } else {
      assert.ok(
        submitCancelOutcome.reason instanceof NotFoundException ||
          submitCancelOutcome.reason instanceof ConflictException,
      );
    }

    // Team finalization: leader, accepted member media, non-leader rejection, departed member rejection
    const team = await prisma.competitionTeam.create({
      data: {
        id: 'team_fin_1',
        competitionId: comp.id,
        name: 'Final Team',
        normalizedName: 'final team',
        leaderId: teamLeader.id,
        status: CompetitionTeamStatus.REGISTERED,
        registeredAt: new Date(),
      },
    });
    await prisma.competitionTeamMember.createMany({
      data: [
        {
          id: 'tm_fin_leader',
          teamId: team.id,
          competitionId: comp.id,
          userId: teamLeader.id,
          role: CompetitionTeamMemberRole.LEADER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        {
          id: 'tm_fin_member',
          teamId: team.id,
          competitionId: comp.id,
          userId: teamMember.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        {
          id: 'tm_fin_departed',
          teamId: team.id,
          competitionId: comp.id,
          userId: departedMember.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.LEFT,
          leftAt: new Date(),
        },
      ],
    });
    const teamReg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_fin_team',
        competitionId: comp.id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: team.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const teamSub = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_fin_team',
        competitionId: comp.id,
        registrationId: teamReg.id,
        createdById: teamLeader.id,
        status: CompetitionSubmissionStatus.DRAFT,
        title: 'Team Final Entry',
        summary: 'Team summary',
      },
    });

    await makeAsset('asset_fin_tleader', teamLeader.id);
    await makeAsset('asset_fin_tmember', teamMember.id);
    await makeAsset('asset_fin_tdeparted', departedMember.id);

    const depJoin = await prisma.competitionSubmissionMedia.create({
      data: { submissionId: teamSub.id, mediaAssetId: 'asset_fin_tdeparted', sortOrder: 0 },
    });

    // Non-leader rejected
    await assert.rejects(() => controller.submitDraft(teamMember, comp.slug), ForbiddenException);

    // Departed member's media rejected
    await assert.rejects(() => controller.submitDraft(teamLeader, comp.slug), ForbiddenException);
    await prisma.competitionSubmissionMedia.delete({ where: { id: depJoin.id } });

    // Attach leader + accepted member media -> team submission succeeds
    await prisma.competitionSubmissionMedia.createMany({
      data: [
        { submissionId: teamSub.id, mediaAssetId: 'asset_fin_tleader', sortOrder: 0 },
        { submissionId: teamSub.id, mediaAssetId: 'asset_fin_tmember', sortOrder: 1 },
      ],
    });

    const teamSubmitRes = await controller.submitDraft(teamLeader, comp.slug);
    assert.equal(teamSubmitRes.data.submission.status, CompetitionSubmissionStatus.SUBMITTED);
    assert.equal(teamSubmitRes.data.version.versionNumber, 1);
    assert.equal(teamSubmitRes.data.version.mediaSnapshot.length, 2);
  } finally {
    await cleanup();
  }
});
