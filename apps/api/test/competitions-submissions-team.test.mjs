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
