import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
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

  const dbName = `talent_hunt_test_617d2c_${crypto.randomBytes(4).toString('hex')}`;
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

test('Reopened submission resubmission, version increment, reopenUntil clearing, and concurrency (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();

  try {
    const eligibilityService = new CompetitionEligibilityService(prisma);
    const mediaService = new MediaService(
      prisma,
      { get: () => undefined },
      { deleteAsset: async () => {} },
    );
    const service = new CompetitionsSubmissionsService(prisma, eligibilityService, mediaService);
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
        id: 'u_resub_admin',
        fullName: 'Resub Admin',
        email: 'resub_admin@example.test',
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
      permissions: ['admin:access', 'competition:manage', 'competition:manage_all'],
    };

    const soloUser = await createTalent('u_resub_solo', 'resub_solo');
    const soloConc = await createTalent('u_resub_conc', 'resub_conc');
    const teamLeader = await createTalent('u_resub_leader', 'resub_leader');
    const teamMember = await createTalent('u_resub_member', 'resub_member');
    const departedMember = await createTalent('u_resub_dep', 'resub_dep');

    const now = Date.now();
    const hour = 60 * 60 * 1000;
    const day = 24 * hour;

    const comp = await prisma.competition.create({
      data: {
        id: 'comp_resub_1',
        slug: 'resub-comp-1',
        title: 'Resubmission Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.BOTH,
        minTeamSize: 2,
        maxTeamSize: 5,
        status: CompetitionStatus.PUBLISHED,
        createdById: adminUser.id,
        registrationStart: new Date(now - 10 * day),
        registrationEnd: new Date(now - 5 * day),
        competitionStart: new Date(now - 8 * day),
        submissionEnd: new Date(now - 1 * day), // original deadline passed
        judgingStart: new Date(now + 2 * day),
        judgingEnd: new Date(now + 4 * day),
        competitionEnd: new Date(now + 5 * day),
      },
    });

    const reopenUntil = new Date(now + 12 * hour);
    const activeReopenNow = new Date(now);
    const justBeforeReopenEnd = new Date(reopenUntil.getTime() - 1);

    const makeAsset = (id, ownerId, status = MediaProcessingStatus.READY) =>
      prisma.mediaAsset.create({
        data: {
          id,
          ownerId,
          resourceType: MediaResourceType.IMAGE,
          category: MediaCategory.PORTFOLIO_PHOTO,
          provider: 'cloudinary',
          providerAssetId: `talent-hunt/test/${id}`,
          secureUrl: `https://res.cloudinary.com/demo/image/upload/${id}.png`,
          mimeType: 'image/png',
          format: 'png',
          sizeBytes: 1024,
          status,
        },
      });

    await makeAsset('asset_resub_v1', soloUser.id);
    await makeAsset('asset_resub_v2', soloUser.id);
    await makeAsset('asset_resub_bad', soloUser.id, MediaProcessingStatus.PENDING_UPLOAD);
    await makeAsset('asset_resub_conc', soloConc.id);
    await makeAsset('asset_resub_tl', teamLeader.id);
    await makeAsset('asset_resub_tm', teamMember.id);
    await makeAsset('asset_resub_dep', departedMember.id);

    // 1. Individual submission: v1 submitted earlier, reopened, edited, resubmitted -> v2
    const soloReg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_resub_solo',
        competitionId: comp.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: soloUser.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const v1Time = new Date(now - 2 * day);
    const soloSub = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_resub_solo',
        competitionId: comp.id,
        registrationId: soloReg.id,
        createdById: soloUser.id,
        submittedById: soloUser.id,
        submittedAt: v1Time,
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Solo v1',
        summary: 'Solo v1 summary',
        currentVersion: 1,
      },
    });
    const ver1 = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_resub_solo_1',
        submissionId: soloSub.id,
        versionNumber: 1,
        submittedByUserId: soloUser.id,
        title: 'Solo v1',
        summary: 'Solo v1 summary',
        externalLinksJson: [],
        mediaSnapshotJson: [{ mediaAssetId: 'asset_resub_v1', sortOrder: 0 }],
        submittedAt: v1Time,
      },
    });
    await prisma.competitionSubmissionVersionMedia.create({
      data: { versionId: ver1.id, mediaAssetId: 'asset_resub_v1', sortOrder: 0 },
    });

    // Admin reopens soloSub
    await service.reopenSubmissionByAdmin(
      adminAuth,
      comp.id,
      soloSub.id,
      { reason: 'Reopen for updated video/photo', reopenUntil: reopenUntil.toISOString() },
      activeReopenNow,
    );

    // Participant edits and attaches v2 asset
    await service.updateDraft(
      soloUser,
      comp.slug,
      {
        title: 'Solo v2',
        summary: 'Solo v2 updated summary',
        externalLinks: ['https://example.com/v2'],
      },
      activeReopenNow,
    );
    await service.attachSubmissionMedia(
      soloUser,
      comp.slug,
      { items: [{ mediaAssetId: 'asset_resub_v2', caption: 'V2 asset' }] },
      activeReopenNow,
    );

    // Deadline boundaries: exact reopenUntil, after reopenUntil, exact judgingStart fail WITHOUT clearing reopenUntil
    await assert.rejects(
      () => service.submitDraft(soloUser, comp.slug, reopenUntil),
      ConflictException,
    );
    await assert.rejects(
      () => service.submitDraft(soloUser, comp.slug, new Date(reopenUntil.getTime() + 1000)),
      ConflictException,
    );
    await assert.rejects(
      () => service.submitDraft(soloUser, comp.slug, comp.judgingStart),
      ConflictException,
    );

    // Failed media validation does NOT clear reopenUntil or create a version
    const badJoin = await prisma.competitionSubmissionMedia.create({
      data: { submissionId: soloSub.id, mediaAssetId: 'asset_resub_bad', sortOrder: 1 },
    });
    await assert.rejects(
      () => service.submitDraft(soloUser, comp.slug, activeReopenNow),
      BadRequestException,
    );
    const afterBadMedia = await prisma.competitionSubmission.findUnique({
      where: { id: soloSub.id },
    });
    assert.equal(afterBadMedia?.status, CompetitionSubmissionStatus.DRAFT);
    assert.equal(afterBadMedia?.reopenUntil?.getTime(), reopenUntil.getTime());
    assert.equal(afterBadMedia?.currentVersion, 1);
    assert.equal(
      await prisma.competitionSubmissionVersion.count({ where: { submissionId: soloSub.id } }),
      1,
    );
    await prisma.competitionSubmissionMedia.delete({ where: { id: badJoin.id } });

    // Audit failure rolls back version creation & reopenUntil clearing
    const rollbackPrisma = {
      $transaction: async (fn) =>
        prisma.$transaction(async (tx) => {
          const proxyTx = new Proxy(tx, {
            get(target, prop) {
              if (prop === 'competitionSubmissionAuditLog') {
                return {
                  create: async () => {
                    throw new Error('Simulated audit failure');
                  },
                };
              }
              return Reflect.get(target, prop);
            },
          });
          return fn(proxyTx);
        }),
    };
    const rollbackService = new CompetitionsSubmissionsService(
      rollbackPrisma,
      eligibilityService,
      mediaService,
    );
    await assert.rejects(
      () => rollbackService.submitDraft(soloUser, comp.slug, activeReopenNow),
      /Simulated audit failure/,
    );
    const afterRollback = await prisma.competitionSubmission.findUnique({
      where: { id: soloSub.id },
    });
    assert.equal(afterRollback?.status, CompetitionSubmissionStatus.DRAFT);
    assert.equal(afterRollback?.reopenUntil?.getTime(), reopenUntil.getTime());
    assert.equal(
      await prisma.competitionSubmissionVersion.count({ where: { submissionId: soloSub.id } }),
      1,
    );

    // Successful resubmission 1ms before reopenUntil
    const resubRes = await service.submitDraft(soloUser, comp.slug, justBeforeReopenEnd);
    assert.equal(resubRes.submission.status, CompetitionSubmissionStatus.SUBMITTED);
    assert.equal(resubRes.submission.currentVersion, 2);
    assert.equal(resubRes.submission.reopenUntil, null);
    assert.equal(resubRes.submission.submittedAt, justBeforeReopenEnd.toISOString());
    assert.equal(resubRes.version.versionNumber, 2);
    assert.equal(resubRes.version.title, 'Solo v2');
    assert.equal(resubRes.version.mediaSnapshot.length, 1);

    // v1 remains immutable and untouched; audit metadata records reopenedResubmission
    const v1After = await prisma.competitionSubmissionVersion.findUnique({
      where: { id: ver1.id },
      include: { mediaAttachments: true },
    });
    assert.equal(v1After?.title, 'Solo v1');
    assert.equal(v1After?.mediaAttachments.length, 1);

    const resubAudits = await prisma.competitionSubmissionAuditLog.findMany({
      where: { submissionId: soloSub.id, action: CompetitionSubmissionAuditAction.SUBMITTED },
    });
    assert.equal(resubAudits.length, 1);
    assert.equal(resubAudits[0].metadata.reopenedResubmission, true);
    assert.equal(resubAudits[0].metadata.previousReopenUntil, reopenUntil.toISOString());
    assert.equal(resubAudits[0].metadata.previousVersion, 1);

    // Duplicate resubmission rejected (409)
    await assert.rejects(
      () => service.submitDraft(soloUser, comp.slug, justBeforeReopenEnd),
      ConflictException,
    );

    // 2. Concurrent resubmissions for soloConc produce exactly 1 new version
    const concReg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_resub_conc',
        competitionId: comp.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: soloConc.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const concSub = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_resub_conc',
        competitionId: comp.id,
        registrationId: concReg.id,
        createdById: soloConc.id,
        status: CompetitionSubmissionStatus.DRAFT,
        title: 'Conc Reopened',
        summary: 'Conc Reopened Summary',
        reopenUntil,
        currentVersion: 1,
      },
    });
    await prisma.competitionSubmissionMedia.create({
      data: { submissionId: concSub.id, mediaAssetId: 'asset_resub_conc', sortOrder: 0 },
    });

    const [c1, c2] = await Promise.allSettled([
      service.submitDraft(soloConc, comp.slug, activeReopenNow),
      service.submitDraft(soloConc, comp.slug, activeReopenNow),
    ]);
    assert.equal([c1, c2].filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal([c1, c2].filter((r) => r.status === 'rejected').length, 1);
    const concAfter = await prisma.competitionSubmission.findUnique({ where: { id: concSub.id } });
    assert.equal(concAfter?.currentVersion, 2);
    assert.equal(concAfter?.reopenUntil, null);

    // 3. Reopened team submission: leader can resubmit, non-leader rejected, departed member media rejected
    const team = await prisma.competitionTeam.create({
      data: {
        id: 'team_resub_1',
        competitionId: comp.id,
        name: 'Resub Team',
        normalizedName: 'resub team',
        leaderId: teamLeader.id,
        status: CompetitionTeamStatus.REGISTERED,
        registeredAt: new Date(now - 6 * day),
      },
    });
    await prisma.competitionTeamMember.createMany({
      data: [
        {
          id: 'tm_resub_leader',
          teamId: team.id,
          competitionId: comp.id,
          userId: teamLeader.id,
          role: CompetitionTeamMemberRole.LEADER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        {
          id: 'tm_resub_member',
          teamId: team.id,
          competitionId: comp.id,
          userId: teamMember.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        {
          id: 'tm_resub_dep',
          teamId: team.id,
          competitionId: comp.id,
          userId: departedMember.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.LEFT,
          leftAt: new Date(now - 2 * day),
        },
      ],
    });
    const teamReg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_resub_team',
        competitionId: comp.id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: team.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const teamSub = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_resub_team',
        competitionId: comp.id,
        registrationId: teamReg.id,
        createdById: teamLeader.id,
        status: CompetitionSubmissionStatus.DRAFT,
        title: 'Team Reopened v2',
        summary: 'Team summary v2',
        reopenUntil,
        currentVersion: 1,
      },
    });

    await assert.rejects(
      () => service.submitDraft(teamMember, comp.slug, activeReopenNow),
      ForbiddenException,
    );

    const depJoin = await prisma.competitionSubmissionMedia.create({
      data: { submissionId: teamSub.id, mediaAssetId: 'asset_resub_dep', sortOrder: 0 },
    });
    await assert.rejects(
      () => service.submitDraft(teamLeader, comp.slug, activeReopenNow),
      ForbiddenException,
    );
    await prisma.competitionSubmissionMedia.delete({ where: { id: depJoin.id } });

    await prisma.competitionSubmissionMedia.createMany({
      data: [
        { submissionId: teamSub.id, mediaAssetId: 'asset_resub_tl', sortOrder: 0 },
        { submissionId: teamSub.id, mediaAssetId: 'asset_resub_tm', sortOrder: 1 },
      ],
    });

    const teamResub = await service.submitDraft(teamLeader, comp.slug, activeReopenNow);
    assert.equal(teamResub.submission.status, CompetitionSubmissionStatus.SUBMITTED);
    assert.equal(teamResub.submission.currentVersion, 2);
    assert.equal(teamResub.submission.reopenUntil, null);
    assert.equal(teamResub.version.versionNumber, 2);
    assert.equal(teamResub.version.mediaSnapshot.length, 2);

    // 4. Concurrent competition cancellation vs resubmission serializes safely
    const concCancelReg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_resub_cancel',
        competitionId: comp.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: departedMember.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    await prisma.competitionSubmission.create({
      data: {
        id: 'sub_resub_cancel',
        competitionId: comp.id,
        registrationId: concCancelReg.id,
        createdById: departedMember.id,
        status: CompetitionSubmissionStatus.DRAFT,
        title: 'Cancel Race',
        summary: 'Cancel Race Summary',
        reopenUntil,
        currentVersion: 1,
      },
    });

    const [cancelOutcome, resubmitOutcome] = await Promise.allSettled([
      adminService.cancelCompetition(adminAuth, comp.id, { reason: 'Cancel race' }),
      service.submitDraft(departedMember, comp.slug, activeReopenNow),
    ]);
    assert.equal(cancelOutcome.status, 'fulfilled');
    if (resubmitOutcome.status === 'fulfilled') {
      assert.equal(resubmitOutcome.value.submission.currentVersion, 2);
    } else {
      assert.ok(
        resubmitOutcome.reason instanceof ConflictException ||
          resubmitOutcome.reason?.status === 404,
      );
    }
  } finally {
    await cleanup();
  }
});
