import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  CompetitionJudgeStatus,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionStatus,
  CompetitionTeamMemberRole,
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
  JudgeConflictDeclarationStatus,
  JudgingAuditAction,
  PrismaClient,
  SubmissionJudgeAssignmentStatus,
  SubmissionScoreRevisionStatus,
  SubmissionScoreRevisionType,
  UserRole,
} from '@prisma/client';
import { OriginCsrfGuard } from '../dist/auth/origin-csrf.guard.js';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { CompetitionEligibilityService } from '../dist/competitions/competition-eligibility.service.js';
import { CompetitionsAdminController } from '../dist/competitions/competitions-admin.controller.js';
import { CompetitionsJudgingController } from '../dist/competitions/competitions-judging.controller.js';
import { CompetitionsJudgingService } from '../dist/competitions/competitions-judging.service.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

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

  const dbName = `talent_hunt_test_617f3b_${crypto.randomBytes(4).toString('hex')}`;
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

function makeGuardContext(cls, handler, request) {
  return {
    getClass: () => cls,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({}),
    }),
  };
}

test('Judging admin & judge controllers enforce auth, RBAC, and OriginCsrfGuard', async () => {
  const reflector = new Reflector();
  const sessionGuard = new SessionAuthGuard({
    getCookieConfig: () => ({ cookieName: 'th_session' }),
    validateSession: async () => null,
  });
  const rbacGuard = new RbacGuard(reflector, new RbacService());

  for (const method of [
    'addJudge',
    'removeJudge',
    'assignSubmissionJudge',
    'removeSubmissionJudge',
    'resolveJudgingConflict',
  ]) {
    const guards =
      Reflect.getMetadata('__guards__', CompetitionsAdminController.prototype[method]) ?? [];
    assert.ok(guards.includes(OriginCsrfGuard), `${method} must require OriginCsrfGuard`);
  }

  const declareHandler = CompetitionsJudgingController.prototype.declareConflict;
  const declareGuards = Reflect.getMetadata('__guards__', declareHandler) ?? [];
  assert.ok(declareGuards.includes(OriginCsrfGuard));

  await assert.rejects(
    () =>
      sessionGuard.canActivate(
        makeGuardContext(CompetitionsJudgingController, declareHandler, {
          headers: {},
          cookies: {},
        }),
      ),
    UnauthorizedException,
  );

  assert.throws(
    () =>
      rbacGuard.canActivate(
        makeGuardContext(CompetitionsJudgingController, declareHandler, {
          authUser: {
            id: 'talent_1',
            roles: [UserRole.TALENT],
            permissions: ['competition:participate'],
          },
        }),
      ),
    /Forbidden/i,
  );

  assert.equal(
    rbacGuard.canActivate(
      makeGuardContext(CompetitionsJudgingController, declareHandler, {
        authUser: {
          id: 'judge_1',
          roles: [UserRole.JUDGE],
          permissions: ['competition:view_assigned', 'competition:score_assigned'],
        },
      }),
    ),
    true,
  );
});

test('CompetitionsJudgingService enforces pool eligibility, assignment rules, min-2 judges, COI, recusal, concurrency, and rollback (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();
  try {
    const eligibilityService = new CompetitionEligibilityService(prisma);
    const service = new CompetitionsJudgingService(prisma, eligibilityService);
    const adminController = new CompetitionsAdminController({}, {}, {}, service);
    const judgeController = new CompetitionsJudgingController(service);

    await prisma.user.createMany({
      data: [
        {
          id: 'adm_j_owner',
          fullName: 'Admin Owner',
          email: 'adm-j-owner@example.test',
          passwordHash: 'hash',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'adm_j_other',
          fullName: 'Admin Other',
          email: 'adm-j-other@example.test',
          passwordHash: 'hash',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'super_j_noperm',
          fullName: 'Super No Perm',
          email: 'super-j-noperm@example.test',
          passwordHash: 'hash',
          role: UserRole.SUPER_ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'super_j_global',
          fullName: 'Super Global',
          email: 'super-j-global@example.test',
          passwordHash: 'hash',
          role: UserRole.SUPER_ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_u_1',
          fullName: 'Judge One',
          email: 'judge-1@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_u_2',
          fullName: 'Judge Two',
          email: 'judge-2@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_u_3',
          fullName: 'Judge Three',
          email: 'judge-3@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_u_4',
          fullName: 'Judge Four',
          email: 'judge-4@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_u_5',
          fullName: 'Judge Five',
          email: 'judge-5@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_u_unverified',
          fullName: 'Judge Unverified',
          email: 'judge-unv@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: false,
        },
        {
          id: 'judge_u_talent_only',
          fullName: 'Talent Only',
          email: 'talent-only@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_u_invited_member',
          fullName: 'Judge Invited Member',
          email: 'judge-inv@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_solo_j',
          fullName: 'Talent Solo',
          email: 'tal-solo-j@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_team_lead',
          fullName: 'Team Lead',
          email: 'tal-team-lead@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
      ],
    });

    const ownerAuth = {
      id: 'adm_j_owner',
      email: 'adm-j-owner@example.test',
      fullName: 'Admin Owner',
      roles: [UserRole.ADMIN],
      permissions: ['admin:access', 'competition:manage'],
    };
    const otherAdminAuth = {
      id: 'adm_j_other',
      email: 'adm-j-other@example.test',
      fullName: 'Admin Other',
      roles: [UserRole.ADMIN],
      permissions: ['admin:access', 'competition:manage'],
    };
    const superNoPermAuth = {
      id: 'super_j_noperm',
      email: 'super-j-noperm@example.test',
      fullName: 'Super No Perm',
      roles: [UserRole.SUPER_ADMIN],
      permissions: ['admin:access', 'competition:manage'],
    };
    const superGlobalAuth = {
      id: 'super_j_global',
      email: 'super-j-global@example.test',
      fullName: 'Super Global',
      roles: [UserRole.SUPER_ADMIN],
      permissions: ['admin:access', 'competition:manage', 'competition:manage_all'],
    };
    const judge1Auth = {
      id: 'judge_u_1',
      email: 'judge-1@example.test',
      fullName: 'Judge One',
      roles: [UserRole.JUDGE],
      permissions: ['competition:view_assigned', 'competition:score_assigned'],
    };
    const judge2Auth = {
      id: 'judge_u_2',
      email: 'judge-2@example.test',
      fullName: 'Judge Two',
      roles: [UserRole.JUDGE],
      permissions: ['competition:view_assigned', 'competition:score_assigned'],
    };

    const baseTime = new Date('2026-12-20T12:00:00.000Z').getTime();
    const hour = 60 * 60 * 1000;
    const day = 24 * hour;
    const judgingStart = new Date(baseTime + 5 * day);
    const judgingEnd = new Date(baseTime + 7 * day);
    const duringJudging = new Date(judgingStart.getTime() + hour);
    const afterJudgingEnd = new Date(judgingEnd.getTime() + hour);

    const comp1 = await prisma.competition.create({
      data: {
        id: 'comp_j_1',
        slug: 'judging-api-1',
        title: 'Judging API 1',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.BOTH,
        minTeamSize: 1,
        maxTeamSize: 4,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_j_owner',
        registrationStart: new Date(baseTime),
        registrationEnd: new Date(baseTime + 2 * day),
        competitionStart: new Date(baseTime + 1 * day),
        submissionEnd: new Date(baseTime + 4 * day),
        judgingStart,
        judgingEnd,
        competitionEnd: new Date(baseTime + 8 * day),
      },
    });
    const comp2 = await prisma.competition.create({
      data: {
        id: 'comp_j_2',
        slug: 'judging-api-2',
        title: 'Judging API 2',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_j_owner',
        registrationStart: new Date(baseTime),
        registrationEnd: new Date(baseTime + 2 * day),
        competitionStart: new Date(baseTime + 1 * day),
        submissionEnd: new Date(baseTime + 4 * day),
        judgingStart,
        judgingEnd,
        competitionEnd: new Date(baseTime + 8 * day),
      },
    });

    await prisma.evaluationCriterion.create({
      data: {
        id: 'crit_j_1',
        competitionId: comp1.id,
        name: 'Overall',
        maxScore: 100,
        weightBps: 10000,
      },
    });

    // Registrations, team, and submissions
    const team1 = await prisma.competitionTeam.create({
      data: {
        id: 'team_j_1',
        competitionId: comp1.id,
        name: 'Team Judging',
        normalizedName: 'team judging',
        leaderId: 'tal_team_lead',
        status: CompetitionTeamStatus.REGISTERED,
        registeredAt: new Date(baseTime + hour),
      },
    });
    await prisma.competitionTeamMember.createMany({
      data: [
        {
          id: 'tm_j_lead',
          teamId: team1.id,
          competitionId: comp1.id,
          userId: 'tal_team_lead',
          role: CompetitionTeamMemberRole.LEADER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        {
          id: 'tm_j_inv',
          teamId: team1.id,
          competitionId: comp1.id,
          userId: 'judge_u_invited_member',
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.INVITED,
        },
      ],
    });

    await prisma.competitionRegistration.createMany({
      data: [
        {
          id: 'reg_j_solo',
          competitionId: comp1.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: 'tal_solo_j',
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        {
          id: 'reg_j_team',
          competitionId: comp1.id,
          registrationType: CompetitionRegistrationType.TEAM,
          teamId: team1.id,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        {
          id: 'reg_j_unlocked',
          competitionId: comp1.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: 'judge_u_talent_only',
          status: CompetitionRegistrationStatus.REGISTERED,
        },
      ],
    });

    const subSolo = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_j_solo',
        competitionId: comp1.id,
        registrationId: 'reg_j_solo',
        createdById: 'tal_solo_j',
        submittedById: 'tal_solo_j',
        submittedAt: new Date(baseTime + 3 * day),
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Solo',
        summary: 'Summary',
        currentVersion: 1,
      },
    });
    const subTeam = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_j_team',
        competitionId: comp1.id,
        registrationId: 'reg_j_team',
        createdById: 'tal_team_lead',
        submittedById: 'tal_team_lead',
        submittedAt: new Date(baseTime + 3 * day),
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Team',
        summary: 'Summary',
        currentVersion: 1,
      },
    });
    await prisma.competitionSubmission.create({
      data: {
        id: 'sub_j_unlocked',
        competitionId: comp1.id,
        registrationId: 'reg_j_unlocked',
        createdById: 'judge_u_talent_only',
        submittedById: 'judge_u_talent_only',
        submittedAt: new Date(baseTime + 3 * day),
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Unlocked',
        summary: 'Summary',
        currentVersion: 1,
      },
    });

    const verSolo = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_j_solo',
        submissionId: subSolo.id,
        versionNumber: 1,
        title: 'Solo',
        summary: 'Summary',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'tal_solo_j',
        submittedAt: new Date(baseTime + 3 * day),
      },
    });
    const verTeam = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_j_team',
        submissionId: subTeam.id,
        versionNumber: 1,
        title: 'Team',
        summary: 'Summary',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'tal_team_lead',
        submittedAt: new Date(baseTime + 3 * day),
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: subSolo.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: judgingStart,
        lockedVersionId: verSolo.id,
        lockedById: 'adm_j_owner',
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: subTeam.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: judgingStart,
        lockedVersionId: verTeam.id,
        lockedById: 'adm_j_owner',
      },
    });

    // 1. Judge eligibility & role validation + ADMIN/SUPER_ADMIN ownership
    await assert.rejects(
      () => service.addCompetitionJudge(otherAdminAuth, comp1.id, { userId: 'judge_u_1' }),
      /permission/i,
    );
    await assert.rejects(
      () => service.addCompetitionJudge(superNoPermAuth, comp1.id, { userId: 'judge_u_1' }),
      /permission/i,
    );
    await assert.rejects(
      () => service.addCompetitionJudge(ownerAuth, comp1.id, { userId: 'judge_u_talent_only' }),
      /JUDGE role/i,
    );
    await assert.rejects(
      () => service.addCompetitionJudge(ownerAuth, comp1.id, { userId: 'judge_u_unverified' }),
      /ACTIVE and email-verified/i,
    );

    // Add judges via controller & service
    const add1 = await adminController.addJudge(ownerAuth, comp1.id, { userId: 'judge_u_1' });
    assert.equal(add1.success, true);
    await service.addCompetitionJudge(superGlobalAuth, comp1.id, { userId: 'judge_u_2' });
    await service.addCompetitionJudge(ownerAuth, comp1.id, { userId: 'judge_u_3' });
    await service.addCompetitionJudge(ownerAuth, comp1.id, { userId: 'judge_u_4' });
    await service.addCompetitionJudge(ownerAuth, comp1.id, { userId: 'judge_u_invited_member' });

    // 2. Duplicate pool membership rejected
    await assert.rejects(
      () => service.addCompetitionJudge(ownerAuth, comp1.id, { userId: 'judge_u_1' }),
      /already an active judge/i,
    );

    // 3. Pool removal & no silent reactivation
    await adminController.removeJudge(ownerAuth, comp1.id, 'judge_u_4', {
      reason: 'Unavailable',
    });
    await assert.rejects(
      () => service.addCompetitionJudge(ownerAuth, comp1.id, { userId: 'judge_u_4' }),
      /cannot be reactivated/i,
    );
    const listedJudges = await adminController.listJudges(ownerAuth, comp1.id);
    assert.equal(listedJudges.data.judges.length, 5);
    assert.equal(
      listedJudges.data.judges.find((j) => j.userId === 'judge_u_4')?.status,
      CompetitionJudgeStatus.REMOVED,
    );

    // 4 & 5. Non-LOCKED and cross-competition assignment rejected
    await assert.rejects(
      () =>
        service.assignJudgeToSubmission(
          ownerAuth,
          comp1.id,
          'sub_j_unlocked',
          { judgeUserId: 'judge_u_1' },
          duringJudging,
        ),
      /Only LOCKED submissions/i,
    );
    await assert.rejects(
      () =>
        service.assignJudgeToSubmission(
          ownerAuth,
          comp2.id,
          subSolo.id,
          { judgeUserId: 'judge_u_1' },
          duringJudging,
        ),
      /not found for this competition/i,
    );

    // 11. Automatic conflict detection (invited team member blocked)
    await assert.rejects(
      () =>
        service.assignJudgeToSubmission(
          ownerAuth,
          comp1.id,
          subTeam.id,
          { judgeUserId: 'judge_u_invited_member' },
          duringJudging,
        ),
      /accepted or invited member/i,
    );

    // 7 & 8. Concurrent duplicate assignment & min-2-judge enforcement
    const [dupA, dupB] = await Promise.allSettled([
      service.assignJudgeToSubmission(
        ownerAuth,
        comp1.id,
        subSolo.id,
        { judgeUserId: 'judge_u_1' },
        duringJudging,
      ),
      service.assignJudgeToSubmission(
        ownerAuth,
        comp1.id,
        subSolo.id,
        { judgeUserId: 'judge_u_1' },
        duringJudging,
      ),
    ]);
    assert.equal([dupA, dupB].filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal([dupA, dupB].filter((r) => r.status === 'rejected').length, 1);

    const assign2 = await service.assignJudgeToSubmission(
      ownerAuth,
      comp1.id,
      subSolo.id,
      { judgeUserId: 'judge_u_2' },
      duringJudging,
    );
    assert.equal(assign2.activeJudgeCount, 2);
    assert.equal(assign2.meetsMinimumJudges, true);

    // Cannot remove judge from submission or pool when at min 2 judges
    await assert.rejects(
      () =>
        service.removeSubmissionJudge(
          ownerAuth,
          comp1.id,
          subSolo.id,
          'judge_u_1',
          { reason: 'Too few' },
          duringJudging,
        ),
      /retain at least 2 active judges/i,
    );
    await assert.rejects(
      () => service.removeCompetitionJudge(ownerAuth, comp1.id, 'judge_u_1', {}, duringJudging),
      /minimum 2 active judges/i,
    );

    // Add 3rd judge, then concurrent removals serialize so active count never drops below 2
    const assign3 = await service.assignJudgeToSubmission(
      ownerAuth,
      comp1.id,
      subSolo.id,
      { judgeUserId: 'judge_u_3' },
      duringJudging,
    );
    assert.equal(assign3.activeJudgeCount, 3);

    const [remA, remB] = await Promise.allSettled([
      service.removeSubmissionJudge(
        ownerAuth,
        comp1.id,
        subSolo.id,
        'judge_u_3',
        { reason: 'Load balance A' },
        duringJudging,
      ),
      service.removeSubmissionJudge(
        ownerAuth,
        comp1.id,
        subSolo.id,
        'judge_u_2',
        { reason: 'Load balance B' },
        duringJudging,
      ),
    ]);
    assert.equal([remA, remB].filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal([remA, remB].filter((r) => r.status === 'rejected').length, 1);

    // Re-ensure judge_u_2 and judge_u_1 are active on subSolo for conflict/recusal tests
    const activeAfterConc = await prisma.submissionJudgeAssignment.findMany({
      where: {
        submissionId: subSolo.id,
        status: {
          in: [
            SubmissionJudgeAssignmentStatus.ASSIGNED,
            SubmissionJudgeAssignmentStatus.IN_PROGRESS,
            SubmissionJudgeAssignmentStatus.COMPLETED,
          ],
        },
      },
      include: { competitionJudge: true },
    });
    assert.equal(activeAfterConc.length, 2);

    // 6. Removed judge cannot be re-assigned to same submission
    const removedAssign = await prisma.submissionJudgeAssignment.findFirst({
      where: { submissionId: subSolo.id, status: SubmissionJudgeAssignmentStatus.REMOVED },
      include: { competitionJudge: true },
    });
    assert.ok(removedAssign);
    await assert.rejects(
      () =>
        service.assignJudgeToSubmission(
          ownerAuth,
          comp1.id,
          subSolo.id,
          { judgeUserId: removedAssign.competitionJudge.userId },
          duringJudging,
        ),
      /already been assigned/i,
    );

    // 12, 13, 14, 15. Conflict declaration -> immediate block -> CONFIRMED_CONFLICT -> RECUSED + score preserved
    const conflictTargetUserId = activeAfterConc.find(
      (a) => a.competitionJudge.userId !== 'judge_u_1',
    ).competitionJudge.userId;
    const conflictTargetAuth =
      conflictTargetUserId === 'judge_u_2'
        ? judge2Auth
        : {
            id: 'judge_u_3',
            email: 'judge-3@example.test',
            fullName: 'Judge Three',
            roles: [UserRole.JUDGE],
            permissions: ['competition:view_assigned', 'competition:score_assigned'],
          };

    // Create historical score + revision on conflictTarget's assignment to verify preservation after recusal
    const targetAssignment = activeAfterConc.find(
      (a) => a.competitionJudge.userId === conflictTargetUserId,
    );
    const histScore = await prisma.submissionScore.create({
      data: {
        id: 'score_hist_1',
        competitionId: comp1.id,
        submissionId: subSolo.id,
        lockedVersionId: verSolo.id,
        assignmentId: targetAssignment.id,
        judgeId: targetAssignment.competitionJudgeId,
      },
    });
    await prisma.submissionScoreRevision.create({
      data: {
        id: 'rev_hist_1',
        submissionScoreId: histScore.id,
        competitionId: comp1.id,
        revisionNumber: 1,
        revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
        status: SubmissionScoreRevisionStatus.FINALIZED,
        weightedScore: '88.0000',
        createdById: conflictTargetUserId,
      },
    });

    // Judge 1 declares conflict -> PENDING_REVIEW immediately blocks access, CLEARED restores access
    const c1 = await service.declareConflict(
      judge1Auth,
      comp1.slug,
      { submissionId: subSolo.id, reason: 'Prior collaboration' },
      duringJudging,
    );
    assert.equal(c1.conflict.status, JudgeConflictDeclarationStatus.PENDING_REVIEW);

    await assert.rejects(
      () =>
        prisma.$transaction((tx) =>
          service.assertJudgeCanAccessSubmission(tx, comp1, subSolo.id, 'judge_u_1', duringJudging),
        ),
      /conflict declaration/i,
    );

    const cleared = await service.resolveConflict(
      ownerAuth,
      comp1.id,
      c1.conflict.id,
      {
        decision: JudgeConflictDeclarationStatus.CLEARED,
        resolutionNote: 'Reviewed and cleared',
      },
      duringJudging,
    );
    assert.equal(cleared.accessRestored, true);

    const accessOk = await prisma.$transaction((tx) =>
      service.assertJudgeCanAccessSubmission(tx, comp1, subSolo.id, 'judge_u_1', duringJudging),
    );
    assert.equal(accessOk.submissionId, subSolo.id);

    // Other judge declares conflict -> CONFIRMED_CONFLICT -> RECUSED + historical score preserved
    const c2 = await service.declareConflict(
      conflictTargetAuth,
      comp1.slug,
      { submissionId: subSolo.id, reason: 'Direct conflict' },
      duringJudging,
    );
    const myConflictsJ1 = await judgeController.listMyConflicts(judge1Auth, comp1.slug);
    assert.equal(myConflictsJ1.data.conflicts.length, 1);
    assert.equal(myConflictsJ1.data.conflicts[0].judgeUserId, 'judge_u_1');

    const confirmed = await adminController.resolveJudgingConflict(
      ownerAuth,
      comp1.id,
      c2.conflict.id,
      {
        decision: JudgeConflictDeclarationStatus.CONFIRMED_CONFLICT,
        resolutionNote: 'Confirmed recusal',
      },
    );
    assert.equal(confirmed.data.assignmentStatus, SubmissionJudgeAssignmentStatus.RECUSED);
    assert.equal(confirmed.data.accessRestored, false);

    // Historical score & revision remain intact
    const preservedRev = await prisma.submissionScoreRevision.findUnique({
      where: { id: 'rev_hist_1' },
    });
    assert.equal(preservedRev?.status, SubmissionScoreRevisionStatus.FINALIZED);

    // 16. After judgingEnd: normal assignment rejected, replacement succeeds without extending scoring
    await service.addCompetitionJudge(ownerAuth, comp1.id, { userId: 'judge_u_5' });
    // Use an active judge not yet assigned to subTeam for post-judgingEnd replacement test
    await service.assignJudgeToSubmission(
      ownerAuth,
      comp1.id,
      subTeam.id,
      { judgeUserId: 'judge_u_1' },
      duringJudging,
    );
    await service.assignJudgeToSubmission(
      ownerAuth,
      comp1.id,
      subTeam.id,
      { judgeUserId: 'judge_u_2' },
      duringJudging,
    );

    await assert.rejects(
      () =>
        service.assignJudgeToSubmission(
          ownerAuth,
          comp1.id,
          subTeam.id,
          { judgeUserId: 'judge_u_3' },
          afterJudgingEnd,
        ),
      /after judgingEnd/i,
    );

    const postEndReplace = await service.removeSubmissionJudge(
      ownerAuth,
      comp1.id,
      subTeam.id,
      'judge_u_2',
      { reason: 'Post-close admin replacement', replacementJudgeUserId: 'judge_u_3' },
      afterJudgingEnd,
    );
    assert.equal(postEndReplace.assignment.status, SubmissionJudgeAssignmentStatus.REMOVED);
    assert.equal(
      postEndReplace.replacementAssignment?.status,
      SubmissionJudgeAssignmentStatus.ASSIGNED,
    );
    assert.equal(postEndReplace.activeJudgeCount, 2);

    await assert.rejects(
      () =>
        prisma.$transaction((tx) =>
          service.assertJudgeCanAccessSubmission(
            tx,
            comp1,
            subTeam.id,
            'judge_u_3',
            afterJudgingEnd,
          ),
        ),
      /Judging window has closed/i,
    );

    // 17. Atomic audit rollback
    const rollbackPrisma = {
      $transaction: async (fn) =>
        prisma.$transaction(async (tx) => {
          const proxyTx = new Proxy(tx, {
            get(target, prop) {
              if (prop === 'judgingAuditLog') {
                return {
                  create: async () => {
                    throw new Error('Simulated judging audit error');
                  },
                };
              }
              return Reflect.get(target, prop);
            },
          });
          return fn(proxyTx);
        }),
    };
    const rollbackService = new CompetitionsJudgingService(rollbackPrisma, eligibilityService);
    await assert.rejects(
      () =>
        rollbackService.assignJudgeToSubmission(
          ownerAuth,
          comp1.id,
          subTeam.id,
          { judgeUserId: 'judge_u_5' },
          duringJudging,
        ),
      /Simulated judging audit error/,
    );
    const j5AfterRollback = await prisma.submissionJudgeAssignment.findFirst({
      where: { submissionId: subTeam.id, competitionJudge: { userId: 'judge_u_5' } },
    });
    assert.equal(j5AfterRollback, null);
  } finally {
    await cleanup();
  }
});
