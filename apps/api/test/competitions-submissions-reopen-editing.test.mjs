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

  const dbName = `talent_hunt_test_617d2b_${crypto.randomBytes(4).toString('hex')}`;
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

test('assertWithinEffectiveSubmissionWindow enforces normal and reopened UTC [start, end) boundaries', () => {
  const eligibility = new CompetitionEligibilityService(null);
  const base = Date.UTC(2026, 11, 20, 12, 0, 0);
  const hour = 60 * 60 * 1000;

  const comp = {
    competitionStart: new Date(base),
    submissionEnd: new Date(base + 48 * hour),
    judgingStart: new Date(base + 96 * hour),
  };

  // Normal window (reopenUntil === null)
  assert.throws(
    () => eligibility.assertWithinEffectiveSubmissionWindow(comp, null, new Date(base - 1)),
    ConflictException,
  );
  eligibility.assertWithinEffectiveSubmissionWindow(comp, null, new Date(base));
  eligibility.assertWithinEffectiveSubmissionWindow(comp, null, new Date(base + 48 * hour - 1));
  assert.throws(
    () => eligibility.assertWithinEffectiveSubmissionWindow(comp, null, new Date(base + 48 * hour)),
    ConflictException,
  );

  // Reopened window after submissionEnd
  const reopenUntil = new Date(base + 72 * hour);
  eligibility.assertWithinEffectiveSubmissionWindow(comp, reopenUntil, new Date(base + 48 * hour));
  eligibility.assertWithinEffectiveSubmissionWindow(
    comp,
    reopenUntil,
    new Date(base + 72 * hour - 1),
  );
  assert.throws(
    () =>
      eligibility.assertWithinEffectiveSubmissionWindow(
        comp,
        reopenUntil,
        new Date(base + 72 * hour),
      ),
    ConflictException,
  );
  assert.throws(
    () =>
      eligibility.assertWithinEffectiveSubmissionWindow(
        comp,
        reopenUntil,
        new Date(base + 72 * hour + 1000),
      ),
    ConflictException,
  );

  // Judging start boundary overrides reopenUntil
  const reopenAtJudging = new Date(base + 100 * hour);
  assert.throws(
    () =>
      eligibility.assertWithinEffectiveSubmissionWindow(
        comp,
        reopenAtJudging,
        new Date(base + 96 * hour),
      ),
    ConflictException,
  );
  assert.throws(
    () =>
      eligibility.assertWithinEffectiveSubmissionWindow(
        comp,
        reopenAtJudging,
        new Date(base + 97 * hour),
      ),
    ConflictException,
  );

  // Expired reopenUntil does NOT fall back to submissionEnd even if now < submissionEnd
  const expiredEarlyReopen = new Date(base + 10 * hour);
  assert.throws(
    () =>
      eligibility.assertWithinEffectiveSubmissionWindow(
        comp,
        expiredEarlyReopen,
        new Date(base + 10 * hour),
      ),
    ConflictException,
  );
});

test('Reopened submission editing window for individual, team, media, and concurrency (isolated PostgreSQL)', async () => {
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

    const soloUser = await createTalent('u_re_solo', 're_solo');
    const leader = await createTalent('u_re_leader', 're_leader');
    const member = await createTalent('u_re_member', 're_member');
    const departed = await createTalent('u_re_departed', 're_departed');

    const now = Date.now();
    const hour = 60 * 60 * 1000;
    const day = 24 * hour;
    const comp = await prisma.competition.create({
      data: {
        id: 'comp_reopen_edit',
        slug: 'reopen-edit-comp',
        title: 'Reopen Edit Comp',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.BOTH,
        minTeamSize: 2,
        maxTeamSize: 5,
        status: CompetitionStatus.PUBLISHED,
        createdById: soloUser.id,
        registrationStart: new Date(now - 10 * day),
        registrationEnd: new Date(now - 5 * day),
        competitionStart: new Date(now - 8 * day),
        submissionEnd: new Date(now - 1 * day), // original submission window already closed
        judgingStart: new Date(now + 2 * day),
        judgingEnd: new Date(now + 4 * day),
        competitionEnd: new Date(now + 5 * day),
      },
    });

    const reopenUntil = new Date(now + 12 * hour);
    const activeTime = new Date(now);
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

    await makeAsset('asset_re_solo_1', soloUser.id);
    await makeAsset('asset_re_solo_2', soloUser.id);
    await makeAsset('asset_re_solo_pend', soloUser.id, MediaProcessingStatus.PENDING_UPLOAD);
    await makeAsset('asset_re_leader_1', leader.id);
    await makeAsset('asset_re_member_1', member.id);
    await makeAsset('asset_re_dep_1', departed.id);

    // Individual reopened submission
    const soloReg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_re_solo',
        competitionId: comp.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: soloUser.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const soloSub = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_re_solo',
        competitionId: comp.id,
        registrationId: soloReg.id,
        createdById: soloUser.id,
        status: CompetitionSubmissionStatus.DRAFT,
        title: 'Solo Reopened',
        summary: 'Solo Reopened Summary',
        reopenUntil,
        currentVersion: 1,
      },
    });

    // Team reopened submission
    const team = await prisma.competitionTeam.create({
      data: {
        id: 'team_re_1',
        competitionId: comp.id,
        name: 'Reopened Team',
        normalizedName: 'reopened team',
        leaderId: leader.id,
        status: CompetitionTeamStatus.REGISTERED,
        registeredAt: new Date(now - 6 * day),
      },
    });
    await prisma.competitionTeamMember.createMany({
      data: [
        {
          id: 'tm_re_leader',
          teamId: team.id,
          competitionId: comp.id,
          userId: leader.id,
          role: CompetitionTeamMemberRole.LEADER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        {
          id: 'tm_re_member',
          teamId: team.id,
          competitionId: comp.id,
          userId: member.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        {
          id: 'tm_re_dep',
          teamId: team.id,
          competitionId: comp.id,
          userId: departed.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.LEFT,
          leftAt: new Date(now - 2 * day),
        },
      ],
    });
    const teamReg = await prisma.competitionRegistration.create({
      data: {
        id: 'reg_re_team',
        competitionId: comp.id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: team.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const teamSub = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_re_team',
        competitionId: comp.id,
        registrationId: teamReg.id,
        createdById: leader.id,
        status: CompetitionSubmissionStatus.DRAFT,
        title: 'Team Reopened',
        summary: 'Team Reopened Summary',
        reopenUntil,
        currentVersion: 1,
      },
    });

    // 1. Individual reopened draft update after submissionEnd
    const soloPatch = await service.updateDraft(
      soloUser,
      comp.slug,
      { title: 'Solo Updated After Deadline' },
      justBeforeReopenEnd,
    );
    assert.equal(soloPatch.submission.title, 'Solo Updated After Deadline');

    // 2. Individual media attach & detach during reopening
    const soloAttach = await service.attachSubmissionMedia(
      soloUser,
      comp.slug,
      { items: [{ mediaAssetId: 'asset_re_solo_1' }] },
      activeTime,
    );
    assert.equal(soloAttach.submission.media.length, 1);

    const soloDetach = await service.detachSubmissionMedia(
      soloUser,
      comp.slug,
      soloAttach.submission.media[0].id,
      activeTime,
    );
    assert.equal(soloDetach.submission.media.length, 0);
    assert.equal(deletedRemoteAssets.length, 0);

    // Check audit metadata includes reopenedEdit & reopenUntil
    const soloAudits = await prisma.competitionSubmissionAuditLog.findMany({
      where: { submissionId: soloSub.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    assert.equal(soloAudits.length, 3);
    assert.equal(soloAudits[0].action, CompetitionSubmissionAuditAction.DRAFT_UPDATED);
    assert.equal(soloAudits[0].metadata.reopenedEdit, true);
    assert.equal(soloAudits[0].metadata.reopenUntil, reopenUntil.toISOString());
    assert.equal(soloAudits[1].action, CompetitionSubmissionAuditAction.MEDIA_ATTACHED);
    assert.equal(soloAudits[1].metadata.reopenedEdit, true);
    assert.equal(soloAudits[2].action, CompetitionSubmissionAuditAction.MEDIA_DETACHED);
    assert.equal(soloAudits[2].metadata.reopenedEdit, true);

    // 3. Team leader updates reopened draft; non-leader rejected (403)
    const teamPatch = await service.updateDraft(
      leader,
      comp.slug,
      { summary: 'Team Updated After Deadline' },
      activeTime,
    );
    assert.equal(teamPatch.submission.summary, 'Team Updated After Deadline');

    await assert.rejects(
      () => service.updateDraft(member, comp.slug, { title: 'Member Fail' }, activeTime),
      ForbiddenException,
    );

    // 4. Accepted team member attaches own media; departed member rejected; non-READY rejected; leader-only detach
    const memberAttach = await service.attachSubmissionMedia(
      member,
      comp.slug,
      { items: [{ mediaAssetId: 'asset_re_member_1' }] },
      activeTime,
    );
    assert.equal(memberAttach.submission.media.length, 1);

    await assert.rejects(
      () =>
        service.attachSubmissionMedia(
          departed,
          comp.slug,
          { items: [{ mediaAssetId: 'asset_re_dep_1' }] },
          activeTime,
        ),
      NotFoundException,
    );
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(
          soloUser,
          comp.slug,
          { items: [{ mediaAssetId: 'asset_re_solo_pend' }] },
          activeTime,
        ),
      BadRequestException,
    );

    const teamMediaId = memberAttach.submission.media[0].id;
    await assert.rejects(
      () => service.detachSubmissionMedia(member, comp.slug, teamMediaId, activeTime),
      ForbiddenException,
    );
    const leaderDetach = await service.detachSubmissionMedia(
      leader,
      comp.slug,
      teamMediaId,
      activeTime,
    );
    assert.equal(leaderDetach.submission.media.length, 0);

    // 5. Exact reopenUntil and judgingStart boundaries rejected (409)
    await assert.rejects(
      () => service.updateDraft(soloUser, comp.slug, { title: 'At ReopenEnd' }, reopenUntil),
      ConflictException,
    );
    await assert.rejects(
      () =>
        service.attachSubmissionMedia(
          soloUser,
          comp.slug,
          { items: [{ mediaAssetId: 'asset_re_solo_2' }] },
          reopenUntil,
        ),
      ConflictException,
    );
    await assert.rejects(
      () =>
        service.updateDraft(soloUser, comp.slug, { title: 'At JudgingStart' }, comp.judgingStart),
      ConflictException,
    );

    // 6. Concurrent reopened PATCH + media attach vs deleteAsset
    const [p1, p2] = await Promise.allSettled([
      service.updateDraft(soloUser, comp.slug, { title: 'Conc Reopen Title' }, activeTime),
      service.updateDraft(soloUser, comp.slug, { summary: 'Conc Reopen Summary' }, activeTime),
    ]);
    assert.equal(p1.status, 'fulfilled');
    assert.equal(p2.status, 'fulfilled');

    const [delRace, attRace] = await Promise.allSettled([
      mediaService.deleteAsset(soloUser, 'asset_re_solo_2'),
      service.attachSubmissionMedia(
        soloUser,
        comp.slug,
        { items: [{ mediaAssetId: 'asset_re_solo_2' }] },
        activeTime,
      ),
    ]);
    assert.equal([delRace, attRace].filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal([delRace, attRace].filter((r) => r.status === 'rejected').length, 1);

    // 7. Audit failure rolls back reopened update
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
      () =>
        rollbackService.updateDraft(
          teamSub ? leader : soloUser,
          comp.slug,
          { title: 'Should Rollback' },
          activeTime,
        ),
      /Simulated audit failure/,
    );
    const teamAfterRollback = await prisma.competitionSubmission.findUnique({
      where: { id: teamSub.id },
    });
    assert.equal(teamAfterRollback?.title, 'Team Reopened');

    // 8. Non-DRAFT and cancelled competition rejected
    await prisma.competitionSubmission.update({
      where: { id: soloSub.id },
      data: { status: CompetitionSubmissionStatus.SUBMITTED },
    });
    await assert.rejects(
      () => service.updateDraft(soloUser, comp.slug, { title: 'Submitted Fail' }, activeTime),
      ConflictException,
    );

    await prisma.competition.update({
      where: { id: comp.id },
      data: { status: CompetitionStatus.CANCELLED },
    });
    await assert.rejects(
      () => service.updateDraft(leader, comp.slug, { title: 'Cancelled Comp' }, activeTime),
      NotFoundException,
    );
  } finally {
    await cleanup();
  }
});
