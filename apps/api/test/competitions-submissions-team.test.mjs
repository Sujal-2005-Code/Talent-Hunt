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

  const dbName = `talent_hunt_test_617b4_${crypto.randomBytes(4).toString('hex')}`;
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

test('Team competition submission draft creation, retrieval, updates, media, and concurrency (isolated PostgreSQL)', async () => {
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

    const leader = await createTalent('u_t_leader', 't_leader_1');
    const member = await createTalent('u_t_member', 't_member_1');
    const invited = await createTalent('u_t_invited', 't_invited_1');
    const declined = await createTalent('u_t_declined', 't_declined_1');
    const removed = await createTalent('u_t_removed', 't_removed_1');
    const left = await createTalent('u_t_left', 't_left_1');
    const leader2 = await createTalent('u_t_leader2', 't_leader_2');
    const wdLeader = await createTalent('u_t_wd_leader', 't_wd_leader');
    const dqLeader = await createTalent('u_t_dq_leader', 't_dq_leader');

    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const fixedNow = new Date(now);

    const compOpen = await prisma.competition.create({
      data: {
        id: 'comp_team_open',
        slug: 'team-open-comp',
        title: 'Team Open Comp',
        description: 'Team competition',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.BOTH,
        minTeamSize: 2,
        maxTeamSize: 5,
        status: CompetitionStatus.PUBLISHED,
        createdById: leader.id,
        registrationStart: new Date(now - 5 * day),
        registrationEnd: new Date(now + 2 * day),
        competitionStart: new Date(now - 1 * day),
        submissionEnd: new Date(now + 5 * day),
        judgingStart: new Date(now + 6 * day),
        judgingEnd: new Date(now + 8 * day),
        competitionEnd: new Date(now + 9 * day),
      },
    });

    const compOther = await prisma.competition.create({
      data: {
        id: 'comp_team_other',
        slug: 'team-other-comp',
        title: 'Team Other Comp',
        description: 'Other competition',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.TEAM,
        minTeamSize: 2,
        maxTeamSize: 5,
        status: CompetitionStatus.PUBLISHED,
        createdById: leader.id,
        registrationStart: new Date(now - 5 * day),
        registrationEnd: new Date(now + 2 * day),
        competitionStart: new Date(now - 1 * day),
        submissionEnd: new Date(now + 5 * day),
        judgingStart: new Date(now + 6 * day),
        judgingEnd: new Date(now + 8 * day),
        competitionEnd: new Date(now + 9 * day),
      },
    });

    // Registered team 1
    const team1 = await prisma.competitionTeam.create({
      data: {
        id: 'team_1',
        competitionId: compOpen.id,
        name: 'Team Alpha',
        normalizedName: 'team alpha',
        leaderId: leader.id,
        status: CompetitionTeamStatus.REGISTERED,
        registeredAt: new Date(),
      },
    });
    await prisma.competitionTeamMember.createMany({
      data: [
        {
          id: 'tm1_leader',
          teamId: team1.id,
          competitionId: compOpen.id,
          userId: leader.id,
          role: CompetitionTeamMemberRole.LEADER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        {
          id: 'tm1_member',
          teamId: team1.id,
          competitionId: compOpen.id,
          userId: member.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        {
          id: 'tm1_invited',
          teamId: team1.id,
          competitionId: compOpen.id,
          userId: invited.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.INVITED,
        },
        {
          id: 'tm1_declined',
          teamId: team1.id,
          competitionId: compOpen.id,
          userId: declined.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.DECLINED,
        },
        {
          id: 'tm1_removed',
          teamId: team1.id,
          competitionId: compOpen.id,
          userId: removed.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.REMOVED,
        },
        {
          id: 'tm1_left',
          teamId: team1.id,
          competitionId: compOpen.id,
          userId: left.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.LEFT,
        },
      ],
    });
    const regTeam1 = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_team_1',
        competitionId: compOpen.id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: team1.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });

    // Registered team 2 (for concurrency test)
    const team2 = await prisma.competitionTeam.create({
      data: {
        id: 'team_2',
        competitionId: compOpen.id,
        name: 'Team Beta',
        normalizedName: 'team beta',
        leaderId: leader2.id,
        status: CompetitionTeamStatus.REGISTERED,
        registeredAt: new Date(),
      },
    });
    await prisma.competitionTeamMember.create({
      data: {
        id: 'tm2_leader',
        teamId: team2.id,
        competitionId: compOpen.id,
        userId: leader2.id,
        role: CompetitionTeamMemberRole.LEADER,
        status: CompetitionTeamMemberStatus.ACCEPTED,
      },
    });
    const regTeam2 = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_team_2',
        competitionId: compOpen.id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: team2.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });

    // Withdrawn & Disqualified teams
    const teamWd = await prisma.competitionTeam.create({
      data: {
        id: 'team_wd',
        competitionId: compOpen.id,
        name: 'Team Withdrawn',
        normalizedName: 'team withdrawn',
        leaderId: wdLeader.id,
        status: CompetitionTeamStatus.WITHDRAWN,
        withdrawnAt: new Date(),
      },
    });
    await prisma.competitionTeamMember.create({
      data: {
        id: 'tm_wd_leader',
        teamId: teamWd.id,
        competitionId: compOpen.id,
        userId: wdLeader.id,
        role: CompetitionTeamMemberRole.LEADER,
        status: CompetitionTeamMemberStatus.ACCEPTED,
      },
    });
    await prisma.competitionRegistration.create({
      data: {
        id: 'reg_team_wd',
        competitionId: compOpen.id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: teamWd.id,
        status: CompetitionRegistrationStatus.WITHDRAWN,
        withdrawnAt: new Date(),
      },
    });

    const teamDq = await prisma.competitionTeam.create({
      data: {
        id: 'team_dq',
        competitionId: compOpen.id,
        name: 'Team Disqualified',
        normalizedName: 'team disqualified',
        leaderId: dqLeader.id,
        status: CompetitionTeamStatus.REGISTERED,
      },
    });
    await prisma.competitionTeamMember.create({
      data: {
        id: 'tm_dq_leader',
        teamId: teamDq.id,
        competitionId: compOpen.id,
        userId: dqLeader.id,
        role: CompetitionTeamMemberRole.LEADER,
        status: CompetitionTeamMemberStatus.ACCEPTED,
      },
    });
    await prisma.competitionRegistration.create({
      data: {
        id: 'reg_team_dq',
        competitionId: compOpen.id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: teamDq.id,
        status: CompetitionRegistrationStatus.DISQUALIFIED,
      },
    });

    // 13. Missing team submission returns 404
    await assert.rejects(() => controller.getSubmission(leader, compOpen.slug), NotFoundException);

    // 2. Accepted nonleader cannot create draft
    await assert.rejects(
      () =>
        controller.createDraft(member, compOpen.slug, {
          title: 'Nonleader Draft',
          summary: 'Should fail',
        }),
      ForbiddenException,
    );

    // 5. Non-accepted members cannot create draft
    for (const nonAccepted of [invited, declined, removed, left]) {
      await assert.rejects(
        () =>
          controller.createDraft(nonAccepted, compOpen.slug, {
            title: 'Non-accepted Draft',
            summary: 'Should fail',
          }),
        NotFoundException,
      );
    }

    // 6. Wrong competition/team relationship rejected
    await assert.rejects(
      () =>
        controller.createDraft(leader, compOther.slug, {
          title: 'Wrong Comp',
          summary: 'Wrong Comp',
        }),
      NotFoundException,
    );

    // 7 & 33. Non-REGISTERED (withdrawn / disqualified) team participation rejected
    await assert.rejects(
      () =>
        controller.createDraft(wdLeader, compOpen.slug, {
          title: 'Withdrawn Team',
          summary: 'Withdrawn',
        }),
      ConflictException,
    );
    await assert.rejects(
      () =>
        controller.createDraft(dqLeader, compOpen.slug, {
          title: 'DQ Team',
          summary: 'DQ',
        }),
      ForbiddenException,
    );

    // 8. Submission window boundaries enforced
    await assert.rejects(
      () =>
        service.createDraft(
          leader,
          compOpen.slug,
          { title: 'At End', summary: 'At End' },
          compOpen.submissionEnd,
        ),
      ConflictException,
    );

    // 1. Team leader creates team draft
    const createdTeamDraft = await controller.createDraft(leader, compOpen.slug, {
      title: 'Team Alpha Entry',
      summary: 'Initial team summary',
      description: 'Team project description',
      externalLinks: ['https://example.com/team-alpha'],
    });
    assert.equal(createdTeamDraft.success, true);
    assert.equal(createdTeamDraft.data.submission.registrationId, regTeam1.id);
    assert.equal(createdTeamDraft.data.submission.status, CompetitionSubmissionStatus.DRAFT);

    // 3. Duplicate draft creation rejected
    await assert.rejects(
      () =>
        controller.createDraft(leader, compOpen.slug, {
          title: 'Duplicate',
          summary: 'Duplicate',
        }),
      ConflictException,
    );

    // 4. Concurrent draft creation for team2 creates only one submission
    const [d1, d2] = await Promise.allSettled([
      service.createDraft(leader2, compOpen.slug, { title: 'Beta A', summary: 'Beta A' }, fixedNow),
      service.createDraft(leader2, compOpen.slug, { title: 'Beta B', summary: 'Beta B' }, fixedNow),
    ]);
    assert.equal([d1, d2].filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal([d1, d2].filter((r) => r.status === 'rejected').length, 1);
    assert.equal(
      await prisma.competitionSubmission.count({ where: { registrationId: regTeam2.id } }),
      1,
    );

    // 9, 10, 11, 12, 14. Retrieval: accepted leader & member can read; non-accepted rejected; GET is read-only
    const leaderRead = await controller.getSubmission(leader, compOpen.slug);
    const memberRead = await controller.getSubmission(member, compOpen.slug);
    assert.equal(leaderRead.data.submission.id, createdTeamDraft.data.submission.id);
    assert.equal(memberRead.data.submission.id, createdTeamDraft.data.submission.id);

    for (const nonAccepted of [invited, declined, removed, left]) {
      await assert.rejects(
        () => controller.getSubmission(nonAccepted, compOpen.slug),
        NotFoundException,
      );
    }

    assert.equal(
      await prisma.competitionSubmissionAuditLog.count({
        where: { submissionId: createdTeamDraft.data.submission.id },
      }),
      1,
    );

    // 15, 16, 17, 21, 22. Team leader updates individual and multiple fields; nonleader rejected; audit & 0 versions
    const patch1 = await controller.updateDraft(leader, compOpen.slug, {
      title: 'Team Alpha Updated',
    });
    assert.equal(patch1.data.submission.title, 'Team Alpha Updated');
    assert.equal(patch1.data.submission.summary, 'Initial team summary');

    const patch2 = await controller.updateDraft(leader, compOpen.slug, {
      summary: 'Updated team summary',
      description: null,
    });
    assert.equal(patch2.data.submission.summary, 'Updated team summary');
    assert.equal(patch2.data.submission.description, null);

    await assert.rejects(
      () => controller.updateDraft(member, compOpen.slug, { title: 'Member Hijack' }),
      ForbiddenException,
    );

    const team1Audits = await prisma.competitionSubmissionAuditLog.findMany({
      where: { submissionId: createdTeamDraft.data.submission.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    assert.equal(team1Audits.length, 3);
    assert.equal(team1Audits[0].action, CompetitionSubmissionAuditAction.DRAFT_CREATED);
    assert.equal(team1Audits[1].action, CompetitionSubmissionAuditAction.DRAFT_UPDATED);
    assert.deepEqual(team1Audits[1].metadata, {
      updatedFields: ['title'],
      participationType: 'TEAM',
      teamId: team1.id,
    });
    assert.equal(
      await prisma.competitionSubmissionVersion.count({
        where: { submissionId: createdTeamDraft.data.submission.id },
      }),
      0,
    );

    // 32. Concurrent draft updates serialize cleanly
    const [up1, up2] = await Promise.allSettled([
      service.updateDraft(leader2, compOpen.slug, { title: 'Beta Conc 1' }, fixedNow),
      service.updateDraft(leader2, compOpen.slug, { summary: 'Beta Conc Sum 2' }, fixedNow),
    ]);
    assert.equal(up1.status, 'fulfilled');
    assert.equal(up2.status, 'fulfilled');

    // 18 & 19. Leader identity mismatch & leader membership mismatch rejected
    await prisma.competitionTeamMember.update({
      where: { id: 'tm1_leader' },
      data: { role: CompetitionTeamMemberRole.MEMBER },
    });
    await assert.rejects(
      () => controller.updateDraft(leader, compOpen.slug, { title: 'Role Mismatch' }),
      ForbiddenException,
    );
    await prisma.competitionTeamMember.update({
      where: { id: 'tm1_leader' },
      data: { role: CompetitionTeamMemberRole.LEADER },
    });

    await prisma.competitionTeam.update({
      where: { id: team1.id },
      data: { leaderId: member.id },
    });
    await assert.rejects(
      () => controller.updateDraft(leader, compOpen.slug, { title: 'LeaderId Mismatch' }),
      ForbiddenException,
    );
    await prisma.competitionTeam.update({
      where: { id: team1.id },
      data: { leaderId: leader.id },
    });

    // 23–31. Media contribution, detachment, sortOrder, 10-cap, concurrency
    const makeAsset = (id, ownerId) =>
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
          status: MediaProcessingStatus.READY,
        },
      });

    await makeAsset('t_asset_leader_1', leader.id);
    await makeAsset('t_asset_member_1', member.id);

    const attLeader = await controller.attachSubmissionMedia(leader, compOpen.slug, {
      items: [{ mediaAssetId: 't_asset_leader_1' }],
    });
    assert.equal(attLeader.data.submission.media.length, 1);

    const attMember = await controller.attachSubmissionMedia(member, compOpen.slug, {
      items: [{ mediaAssetId: 't_asset_member_1' }],
    });
    assert.equal(attMember.data.submission.media.length, 2);

    // Member cannot attach leader's asset
    await assert.rejects(
      () =>
        controller.attachSubmissionMedia(member, compOpen.slug, {
          items: [{ mediaAssetId: 't_asset_leader_1' }],
        }),
      ConflictException,
    );

    // Nonleader cannot detach; leader can detach and MediaAsset stays intact
    const memberMediaId = attMember.data.submission.media[1].id;
    await assert.rejects(
      () => controller.detachSubmissionMedia(member, compOpen.slug, memberMediaId),
      ForbiddenException,
    );
    const detLeader = await controller.detachSubmissionMedia(leader, compOpen.slug, memberMediaId);
    assert.equal(detLeader.data.submission.media.length, 1);
    assert.deepEqual(
      detLeader.data.submission.media.map((m) => m.sortOrder),
      [0],
    );
    assert.equal(deletedRemoteAssets.length, 0);

    // Concurrent team attachment cannot exceed 10
    const concIds = [];
    for (let i = 0; i < 10; i += 1) {
      const id = `t_conc_asset_${i}`;
      await makeAsset(id, leader.id);
      concIds.push(id);
    }
    const [cap1, cap2] = await Promise.allSettled([
      service.attachSubmissionMedia(
        leader,
        compOpen.slug,
        { items: concIds.slice(0, 6).map((mediaAssetId) => ({ mediaAssetId })) },
        fixedNow,
      ),
      service.attachSubmissionMedia(
        leader,
        compOpen.slug,
        { items: concIds.slice(6, 10).map((mediaAssetId) => ({ mediaAssetId })) },
        fixedNow,
      ),
    ]);
    const team1MediaCount = await prisma.competitionSubmissionMedia.count({
      where: { submissionId: createdTeamDraft.data.submission.id },
    });
    assert.ok(team1MediaCount <= 10);
    assert.equal([cap1, cap2].filter((r) => r.status === 'fulfilled').length, 1);

    // 34. Fresh DB membership change (remove member) immediately revokes read & attach access
    await prisma.competitionTeamMember.update({
      where: { id: 'tm1_member' },
      data: { status: CompetitionTeamMemberStatus.REMOVED, removedAt: new Date() },
    });
    await assert.rejects(() => controller.getSubmission(member, compOpen.slug), NotFoundException);
    await assert.rejects(
      () =>
        controller.attachSubmissionMedia(member, compOpen.slug, {
          items: [{ mediaAssetId: 't_asset_member_1' }],
        }),
      NotFoundException,
    );

    // 20. Submitted/locked/disqualified submissions cannot be updated
    let lockedTeamVersionId = null;
    for (const blockedStatus of [
      CompetitionSubmissionStatus.SUBMITTED,
      CompetitionSubmissionStatus.LOCKED,
      CompetitionSubmissionStatus.DISQUALIFIED,
    ]) {
      if (blockedStatus === CompetitionSubmissionStatus.LOCKED) {
        const currentSubmission = await prisma.competitionSubmission.findUniqueOrThrow({
          where: { id: createdTeamDraft.data.submission.id },
        });
        const lockedVersion = await prisma.competitionSubmissionVersion.create({
          data: {
            submissionId: currentSubmission.id,
            versionNumber: 1,
            title: currentSubmission.title,
            summary: currentSubmission.summary,
            description: currentSubmission.description,
            externalLinksJson: currentSubmission.externalLinks,
            mediaSnapshotJson: [],
            submittedByUserId: leader.id,
            submittedAt: new Date(),
          },
        });
        lockedTeamVersionId = lockedVersion.id;
      }
      await prisma.competitionSubmission.update({
        where: { id: createdTeamDraft.data.submission.id },
        data: {
          status: blockedStatus,
          ...(blockedStatus === CompetitionSubmissionStatus.LOCKED
            ? {
                currentVersion: 1,
                lockedAt: new Date(),
                lockedVersionId: lockedTeamVersionId,
                lockedById: null,
              }
            : {}),
          disqualifiedAt:
            blockedStatus === CompetitionSubmissionStatus.DISQUALIFIED ? new Date() : null,
        },
      });
      await assert.rejects(
        () => controller.updateDraft(leader, compOpen.slug, { title: `Blocked ${blockedStatus}` }),
        ConflictException,
      );
    }
  } finally {
    await cleanup();
  }
});

test('BOTH-mode submission resolution matches across reads and writes for overlapping team and individual records', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();

  try {
    const eligibilityService = new CompetitionEligibilityService(prisma);
    const mediaService = new MediaService(
      prisma,
      { get: () => undefined },
      { deleteAsset: async () => undefined },
    );
    const service = new CompetitionsSubmissionsService(prisma, eligibilityService, mediaService);
    const controller = new CompetitionsSubmissionsController(service);

    const now = new Date();
    const talentRole = await prisma.role.upsert({
      where: { name: UserRole.TALENT },
      update: {},
      create: { name: UserRole.TALENT, description: 'Talent' },
    });
    const createBothTalent = async (id, username) => {
      await prisma.user.create({
        data: {
          id,
          email: `${username}@talenthunt.test`,
          passwordHash: 'hash',
          fullName: `User ${username}`,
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
        email: `${username}@talenthunt.test`,
        fullName: `User ${username}`,
        roles: [UserRole.TALENT],
        permissions: ['competition:participate'],
      };
    };

    const leaderSession = await createBothTalent('both_leader', 'bothleader');
    const memberSession = await createBothTalent('both_member', 'bothmember');
    const invitedSession = await createBothTalent('both_invited', 'bothinvited');
    const leaderUser = { id: leaderSession.id };
    const memberUser = { id: memberSession.id };
    const invitedUser = { id: invitedSession.id };

    const competition = await prisma.competition.create({
      data: {
        slug: 'both-resolution-open',
        title: 'Both Resolution Open',
        description: 'BOTH mode test',
        rules: 'Rules',
        status: CompetitionStatus.PUBLISHED,
        participationMode: CompetitionParticipationMode.BOTH,
        minTeamSize: 2,
        maxTeamSize: 4,
        createdById: leaderUser.id,
        registrationStart: new Date(now.getTime() - 86_400_000),
        registrationEnd: new Date(now.getTime() + 86_400_000),
        competitionStart: new Date(now.getTime() - 3600_000),
        submissionEnd: new Date(now.getTime() + 2 * 86_400_000),
        judgingStart: new Date(now.getTime() + 3 * 86_400_000),
        judgingEnd: new Date(now.getTime() + 4 * 86_400_000),
        competitionEnd: new Date(now.getTime() + 5 * 86_400_000),
        publishedAt: new Date(now.getTime() - 86_400_000),
      },
    });

    const [leaderIndReg, invitedIndReg, registeredTeam, withdrawnTeam, formingTeam] =
      await Promise.all([
        prisma.competitionRegistration.create({
          data: {
            competitionId: competition.id,
            registrationType: CompetitionRegistrationType.INDIVIDUAL,
            userId: leaderUser.id,
            status: CompetitionRegistrationStatus.REGISTERED,
            registeredAt: now,
          },
        }),
        prisma.competitionRegistration.create({
          data: {
            competitionId: competition.id,
            registrationType: CompetitionRegistrationType.INDIVIDUAL,
            userId: invitedUser.id,
            status: CompetitionRegistrationStatus.REGISTERED,
            registeredAt: now,
          },
        }),
        prisma.competitionTeam.create({
          data: {
            competitionId: competition.id,
            name: 'Both Registered Team',
            normalizedName: 'both registered team',
            leaderId: leaderUser.id,
            status: CompetitionTeamStatus.REGISTERED,
            registeredAt: now,
          },
        }),
        prisma.competitionTeam.create({
          data: {
            competitionId: competition.id,
            name: 'Both Withdrawn Team',
            normalizedName: 'both withdrawn team',
            leaderId: leaderUser.id,
            status: CompetitionTeamStatus.WITHDRAWN,
            withdrawnAt: now,
          },
        }),
        prisma.competitionTeam.create({
          data: {
            competitionId: competition.id,
            name: 'Both Forming Team',
            normalizedName: 'both forming team',
            leaderId: leaderUser.id,
            status: CompetitionTeamStatus.FORMING,
          },
        }),
      ]);

    const regTeamReg = await prisma.competitionRegistration.create({
      data: {
        competitionId: competition.id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: registeredTeam.id,
        status: CompetitionRegistrationStatus.REGISTERED,
        registeredAt: now,
      },
    });
    await prisma.competitionRegistration.create({
      data: {
        competitionId: competition.id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: withdrawnTeam.id,
        status: CompetitionRegistrationStatus.WITHDRAWN,
        withdrawnAt: now,
      },
    });

    await prisma.competitionTeamMember.createMany({
      data: [
        {
          teamId: registeredTeam.id,
          competitionId: competition.id,
          userId: leaderUser.id,
          role: CompetitionTeamMemberRole.LEADER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
          invitedAt: now,
          respondedAt: now,
        },
        {
          teamId: registeredTeam.id,
          competitionId: competition.id,
          userId: memberUser.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
          invitedAt: now,
          respondedAt: now,
        },
        {
          teamId: registeredTeam.id,
          competitionId: competition.id,
          userId: invitedUser.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.INVITED,
          invitedAt: now,
        },
      ],
    });

    await prisma.mediaAsset.create({
      data: {
        id: 'both_member_asset',
        owner: { connect: { id: memberUser.id } },
        category: MediaCategory.PORTFOLIO_PHOTO,
        resourceType: MediaResourceType.IMAGE,
        provider: 'cloudinary',
        providerAssetId: 'both_member_pub',
        secureUrl: 'https://cdn.example.com/both-member.jpg',
        thumbnailUrl: 'https://cdn.example.com/both-member-thumb.jpg',
        mimeType: 'image/jpeg',
        format: 'jpg',
        sizeBytes: 1024,
        status: MediaProcessingStatus.READY,
      },
    });

    // 1. Overlapping INDIVIDUAL REGISTERED + ACCEPTED REGISTERED team resolves to TEAM
    const createdTeam = await controller.createDraft(leaderSession, competition.slug, {
      title: 'Team Precedence Draft',
      summary: 'Created under team registration',
    });
    assert.equal(createdTeam.data.submission.registrationId, regTeamReg.id);

    const readByLeader = await controller.getSubmission(leaderSession, competition.slug);
    assert.equal(readByLeader.data.submission.registrationId, regTeamReg.id);

    const readByMember = await controller.getSubmission(memberSession, competition.slug);
    assert.equal(readByMember.data.submission.registrationId, regTeamReg.id);

    // Member can attach own READY media, but cannot update, detach, or submit
    const attached = await controller.attachSubmissionMedia(memberSession, competition.slug, {
      items: [{ mediaAssetId: 'both_member_asset' }],
    });
    assert.equal(attached.data.submission.media.length, 1);
    await assert.rejects(
      () => controller.updateDraft(memberSession, competition.slug, { title: 'Member Edit' }),
      ForbiddenException,
    );
    await assert.rejects(
      () =>
        controller.detachSubmissionMedia(
          memberSession,
          competition.slug,
          attached.data.submission.media[0].id,
        ),
      ForbiddenException,
    );
    await assert.rejects(
      () => controller.submitDraft(memberSession, competition.slug),
      ForbiddenException,
    );

    // 2. Non-ACCEPTED (INVITED) team membership + INDIVIDUAL REGISTERED resolves to INDIVIDUAL
    const createdInd = await controller.createDraft(invitedSession, competition.slug, {
      title: 'Invited Individual Draft',
      summary: 'Individual fallback',
    });
    assert.equal(createdInd.data.submission.registrationId, invitedIndReg.id);
    const readInd = await controller.getSubmission(invitedSession, competition.slug);
    assert.equal(readInd.data.submission.registrationId, invitedIndReg.id);

    // 3. ACCEPTED WITHDRAWN team + INDIVIDUAL REGISTERED rejects both reads and writes consistently
    await prisma.competitionTeamMember.updateMany({
      where: { teamId: registeredTeam.id, userId: leaderUser.id },
      data: { status: CompetitionTeamMemberStatus.LEFT, leftAt: now },
    });
    await prisma.competitionTeamMember.create({
      data: {
        teamId: withdrawnTeam.id,
        competitionId: competition.id,
        userId: leaderUser.id,
        role: CompetitionTeamMemberRole.LEADER,
        status: CompetitionTeamMemberStatus.ACCEPTED,
        invitedAt: now,
        respondedAt: now,
      },
    });

    await assert.rejects(
      () => controller.getSubmission(leaderSession, competition.slug),
      ConflictException,
    );
    await assert.rejects(
      () =>
        controller.createDraft(leaderSession, competition.slug, {
          title: 'Should Reject Withdrawn',
          summary: 'No fallback to individual',
        }),
      ConflictException,
    );

    // 4. ACCEPTED FORMING team + INDIVIDUAL REGISTERED rejects both reads and writes consistently
    await prisma.competitionTeamMember.updateMany({
      where: { teamId: withdrawnTeam.id, userId: leaderUser.id },
      data: { status: CompetitionTeamMemberStatus.LEFT, leftAt: now },
    });
    await prisma.competitionTeamMember.create({
      data: {
        teamId: formingTeam.id,
        competitionId: competition.id,
        userId: leaderUser.id,
        role: CompetitionTeamMemberRole.LEADER,
        status: CompetitionTeamMemberStatus.ACCEPTED,
        invitedAt: now,
        respondedAt: now,
      },
    });

    await assert.rejects(
      () => controller.getSubmission(leaderSession, competition.slug),
      NotFoundException,
    );
    await assert.rejects(
      () =>
        controller.createDraft(leaderSession, competition.slug, {
          title: 'Should Reject Forming',
          summary: 'No fallback to individual',
        }),
      NotFoundException,
    );
    assert.ok(leaderIndReg.id);
  } finally {
    await cleanup();
  }
});

test('COMPLETED competitions allow read-only GET /submission for eligible participants while rejecting unauthorized reads and all mutations', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();

  try {
    const eligibilityService = new CompetitionEligibilityService(prisma);
    const mediaService = new MediaService(
      prisma,
      { get: () => undefined },
      { deleteAsset: async () => undefined },
    );
    const service = new CompetitionsSubmissionsService(prisma, eligibilityService, mediaService);
    const controller = new CompetitionsSubmissionsController(service);

    const now = new Date();
    const talentRole = await prisma.role.upsert({
      where: { name: UserRole.TALENT },
      update: {},
      create: { name: UserRole.TALENT, description: 'Talent' },
    });

    const createTalent = async (id, username) => {
      await prisma.user.create({
        data: {
          id,
          email: `${username}@talenthunt.test`,
          passwordHash: 'hash',
          fullName: `User ${username}`,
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
        email: `${username}@talenthunt.test`,
        fullName: `User ${username}`,
        roles: [UserRole.TALENT],
        permissions: ['competition:participate'],
      };
    };

    const indSession = await createTalent('comp_ind_1', 'compind1');
    const leaderSession = await createTalent('comp_lead_1', 'complead1');
    const memberSession = await createTalent('comp_mem_1', 'compmem1');
    const outsiderSession = await createTalent('comp_out_1', 'compout1');

    const comp = await prisma.competition.create({
      data: {
        slug: 'completed-read-only-open',
        title: 'Completed Read Only Open',
        description: 'Completed competition',
        rules: 'Rules',
        status: CompetitionStatus.COMPLETED,
        participationMode: CompetitionParticipationMode.BOTH,
        minTeamSize: 2,
        maxTeamSize: 4,
        createdById: indSession.id,
        registrationStart: new Date(now.getTime() - 10 * 86_400_000),
        registrationEnd: new Date(now.getTime() - 8 * 86_400_000),
        competitionStart: new Date(now.getTime() - 7 * 86_400_000),
        submissionEnd: new Date(now.getTime() - 5 * 86_400_000),
        judgingStart: new Date(now.getTime() - 4 * 86_400_000),
        judgingEnd: new Date(now.getTime() - 2 * 86_400_000),
        competitionEnd: new Date(now.getTime() - 1 * 86_400_000),
        publishedAt: new Date(now.getTime() - 10 * 86_400_000),
      },
    });

    const indReg = await prisma.competitionRegistration.create({
      data: {
        competitionId: comp.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: indSession.id,
        status: CompetitionRegistrationStatus.REGISTERED,
        registeredAt: new Date(now.getTime() - 9 * 86_400_000),
      },
    });

    const team = await prisma.competitionTeam.create({
      data: {
        competitionId: comp.id,
        name: 'Completed Squad',
        normalizedName: 'completed squad',
        leaderId: leaderSession.id,
        status: CompetitionTeamStatus.REGISTERED,
        registeredAt: new Date(now.getTime() - 9 * 86_400_000),
      },
    });

    const teamReg = await prisma.competitionRegistration.create({
      data: {
        competitionId: comp.id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: team.id,
        status: CompetitionRegistrationStatus.REGISTERED,
        registeredAt: new Date(now.getTime() - 9 * 86_400_000),
      },
    });

    await prisma.competitionTeamMember.createMany({
      data: [
        {
          teamId: team.id,
          competitionId: comp.id,
          userId: leaderSession.id,
          role: CompetitionTeamMemberRole.LEADER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
          invitedAt: now,
          respondedAt: now,
        },
        {
          teamId: team.id,
          competitionId: comp.id,
          userId: memberSession.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
          invitedAt: now,
          respondedAt: now,
        },
      ],
    });

    const indSub = await prisma.competitionSubmission.create({
      data: {
        competitionId: comp.id,
        registrationId: indReg.id,
        createdById: indSession.id,
        submittedById: indSession.id,
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Individual Final Entry',
        summary: 'Individual summary',
        currentVersion: 1,
        submittedAt: new Date(now.getTime() - 6 * 86_400_000),
      },
    });
    const indVersion = await prisma.competitionSubmissionVersion.create({
      data: {
        submissionId: indSub.id,
        versionNumber: 1,
        title: indSub.title,
        summary: indSub.summary,
        description: indSub.description,
        externalLinksJson: indSub.externalLinks,
        mediaSnapshotJson: [],
        submittedByUserId: indSession.id,
        submittedAt: indSub.submittedAt,
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: indSub.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: new Date(now.getTime() - 5 * 86_400_000),
        lockedVersionId: indVersion.id,
      },
    });

    const teamSub = await prisma.competitionSubmission.create({
      data: {
        competitionId: comp.id,
        registrationId: teamReg.id,
        createdById: leaderSession.id,
        submittedById: leaderSession.id,
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Team Final Entry',
        summary: 'Team summary',
        currentVersion: 1,
        submittedAt: new Date(now.getTime() - 6 * 86_400_000),
      },
    });
    const teamVersion = await prisma.competitionSubmissionVersion.create({
      data: {
        submissionId: teamSub.id,
        versionNumber: 1,
        title: teamSub.title,
        summary: teamSub.summary,
        description: teamSub.description,
        externalLinksJson: teamSub.externalLinks,
        mediaSnapshotJson: [],
        submittedByUserId: leaderSession.id,
        submittedAt: teamSub.submittedAt,
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: teamSub.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: new Date(now.getTime() - 5 * 86_400_000),
        lockedVersionId: teamVersion.id,
      },
    });

    await prisma.mediaAsset.create({
      data: {
        id: 'comp_done_asset',
        owner: { connect: { id: leaderSession.id } },
        category: MediaCategory.PORTFOLIO_PHOTO,
        resourceType: MediaResourceType.IMAGE,
        provider: 'cloudinary',
        providerAssetId: 'comp_done_pub',
        secureUrl: 'https://cdn.example.com/done.jpg',
        thumbnailUrl: 'https://cdn.example.com/done-thumb.jpg',
        mimeType: 'image/jpeg',
        format: 'jpg',
        sizeBytes: 1024,
        status: MediaProcessingStatus.READY,
      },
    });

    const subMedia = await prisma.competitionSubmissionMedia.create({
      data: {
        submissionId: teamSub.id,
        mediaAssetId: 'comp_done_asset',
        sortOrder: 0,
      },
    });

    const indRead = await controller.getSubmission(indSession, comp.slug);
    assert.equal(indRead.data.submission.title, 'Individual Final Entry');

    const leaderRead = await controller.getSubmission(leaderSession, comp.slug);
    assert.equal(leaderRead.data.submission.title, 'Team Final Entry');
    assert.equal(leaderRead.data.submission.media.length, 1);

    const memberRead = await controller.getSubmission(memberSession, comp.slug);
    assert.equal(memberRead.data.submission.title, 'Team Final Entry');

    await assert.rejects(
      () => controller.getSubmission(outsiderSession, comp.slug),
      NotFoundException,
    );

    await assert.rejects(
      () =>
        controller.createDraft(outsiderSession, comp.slug, {
          title: 'Blocked Create',
          summary: 'Blocked',
        }),
      NotFoundException,
    );
    await assert.rejects(
      () => controller.updateDraft(leaderSession, comp.slug, { title: 'Blocked Update' }),
      NotFoundException,
    );
    await assert.rejects(
      () =>
        controller.attachSubmissionMedia(memberSession, comp.slug, {
          items: [{ mediaAssetId: 'comp_done_asset' }],
        }),
      NotFoundException,
    );
    await assert.rejects(
      () => controller.detachSubmissionMedia(leaderSession, comp.slug, subMedia.id),
      NotFoundException,
    );
    await assert.rejects(() => controller.submitDraft(leaderSession, comp.slug), NotFoundException);
  } finally {
    await cleanup();
  }
});
