import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionTeamAuditAction,
  CompetitionTeamMemberRole,
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
  OnboardingProgressState,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { OriginCsrfGuard } from '../dist/auth/origin-csrf.guard.js';
import { CompetitionEligibilityService } from '../dist/competitions/competition-eligibility.service.js';
import { CompetitionsRegistrationService } from '../dist/competitions/competitions-registration.service.js';
import { CompetitionsTeamsController } from '../dist/competitions/competitions-teams.controller.js';
import { CompetitionsTeamsService } from '../dist/competitions/competitions-teams.service.js';
import { CreateCompetitionTeamDto } from '../dist/competitions/dto/create-competition-team.dto.js';
import { InviteTeamMemberDto } from '../dist/competitions/dto/invite-team-member.dto.js';
import { TransferTeamLeadershipDto } from '../dist/competitions/dto/transfer-team-leadership.dto.js';
import { resolvePermissionsForRoles } from '../dist/rbac/rbac.catalog.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

function makeAuthUser(id, roles = [UserRole.TALENT]) {
  return {
    id,
    fullName: `User ${id}`,
    email: `${id}@example.test`,
    role: roles[0],
    roles,
    permissions: resolvePermissionsForRoles(roles),
    status: AccountStatus.ACTIVE,
    createdAt: new Date(),
  };
}

test('Teams RBAC, OriginCsrfGuard, and DTO validation enforce security boundaries', async () => {
  const reflector = new Reflector();
  const rbacGuard = new RbacGuard(reflector, new RbacService({}));
  const handler = CompetitionsTeamsController.prototype.createTeam;

  const makeCtx = (authUser) => ({
    getHandler: () => handler,
    getClass: () => CompetitionsTeamsController,
    switchToHttp: () => ({ getRequest: () => ({ authUser }) }),
  });

  assert.throws(() => rbacGuard.canActivate(makeCtx(undefined)), UnauthorizedException);
  for (const role of [UserRole.RECRUITER, UserRole.JUDGE, UserRole.ADMIN, UserRole.MODERATOR]) {
    assert.throws(
      () => rbacGuard.canActivate(makeCtx(makeAuthUser(`u_${role}`, [role]))),
      ForbiddenException,
    );
  }
  assert.equal(rbacGuard.canActivate(makeCtx(makeAuthUser('u_talent', [UserRole.TALENT]))), true);

  const csrfGuard = new OriginCsrfGuard({
    get: (key) => (key === 'FRONTEND_ORIGIN' ? 'http://localhost:3000' : undefined),
  });
  assert.throws(
    () =>
      csrfGuard.canActivate({
        switchToHttp: () => ({
          getRequest: () => ({ method: 'POST', headers: { origin: 'https://evil.example' } }),
        }),
      }),
    ForbiddenException,
  );
  assert.equal(
    csrfGuard.canActivate({
      switchToHttp: () => ({
        getRequest: () => ({ method: 'POST', headers: { origin: 'http://localhost:3000' } }),
      }),
    }),
    true,
  );

  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  const validTeam = await pipe.transform(
    { name: '  Pixel Pioneers  ' },
    { type: 'body', metatype: CreateCompetitionTeamDto },
  );
  assert.equal(validTeam.name, 'Pixel Pioneers');
  await assert.rejects(
    () => pipe.transform({ name: 'A' }, { type: 'body', metatype: CreateCompetitionTeamDto }),
    BadRequestException,
  );

  const validInvite = await pipe.transform(
    { username: '  TALENT_USER_1  ' },
    { type: 'body', metatype: InviteTeamMemberDto },
  );
  assert.equal(validInvite.username, 'talent_user_1');
  await assert.rejects(
    () =>
      pipe.transform({ username: 'bad-user!' }, { type: 'body', metatype: InviteTeamMemberDto }),
    BadRequestException,
  );

  await assert.rejects(
    () =>
      pipe.transform(
        { targetUserId: 'bad id' },
        { type: 'body', metatype: TransferTeamLeadershipDto },
      ),
    BadRequestException,
  );
});

test('Live PostgreSQL team creation, invitations, registration, withdrawal, leadership transfer, and concurrency', async () => {
  const prisma = new PrismaClient();
  await prisma.$connect();

  const eligibilityService = new CompetitionEligibilityService(prisma);
  const regService = new CompetitionsRegistrationService(prisma, eligibilityService);
  const teamsService = new CompetitionsTeamsService(prisma, eligibilityService);
  const controller = new CompetitionsTeamsController(teamsService);

  const runId = crypto.randomBytes(4).toString('hex');
  const adminId = `tm_admin_${runId}`;
  const users = Array.from({ length: 7 }, (_, i) => ({
    id: `tm_u${i}_${runId}`,
    username: `tm_u${i}_${runId}`.slice(0, 30),
  }));
  const [u0, u1, u2, u3, u4, u5, u6] = users;

  const compTeamSlug = `tm-team-${runId}`;
  const compBothSlug = `tm-both-${runId}`;
  const compIndivSlug = `tm-indiv-${runId}`;
  const compCapSlug = `tm-cap-${runId}`;
  const createdCompIds = [];
  let talentRoleId;

  const regStart = new Date('2028-08-01T10:00:00.000Z');
  const regEnd = new Date('2028-08-08T10:00:00.000Z');
  const baseDates = {
    registrationStart: regStart,
    registrationEnd: regEnd,
    competitionStart: new Date('2028-08-02T10:00:00.000Z'),
    submissionEnd: new Date('2028-08-15T10:00:00.000Z'),
    judgingStart: new Date('2028-08-16T10:00:00.000Z'),
    judgingEnd: new Date('2028-08-20T10:00:00.000Z'),
    competitionEnd: new Date('2028-08-21T10:00:00.000Z'),
  };
  const insideWindow = new Date(regStart.getTime() + 60_000);

  try {
    const talentRole = await prisma.role.upsert({
      where: { name: UserRole.TALENT },
      update: {},
      create: {
        name: UserRole.TALENT,
        description: 'Talent role',
        isSystem: true,
      },
    });
    talentRoleId = talentRole.id;

    await prisma.user.create({
      data: {
        id: adminId,
        fullName: 'Team Admin',
        email: `${adminId}@example.test`,
        passwordHash: 'hash',
        role: UserRole.ADMIN,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });

    for (const u of users) {
      await prisma.user.create({
        data: {
          id: u.id,
          fullName: `Talent ${u.username}`,
          email: `${u.id}@example.test`,
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
          userRoles: { create: [{ roleId: talentRoleId }] },
          userProfile: {
            create: {
              username: u.username,
              displayName: `Display ${u.username}`,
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
    }

    const compTeam = await prisma.competition.create({
      data: {
        slug: compTeamSlug,
        title: `Team Comp ${runId}`,
        description: 'Team competition',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.TEAM,
        minTeamSize: 2,
        maxTeamSize: 3,
        status: CompetitionStatus.PUBLISHED,
        createdById: adminId,
        ...baseDates,
      },
    });
    createdCompIds.push(compTeam.id);

    const compBoth = await prisma.competition.create({
      data: {
        slug: compBothSlug,
        title: `Both Comp ${runId}`,
        description: 'Both competition',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.BOTH,
        minTeamSize: 2,
        maxTeamSize: 3,
        status: CompetitionStatus.PUBLISHED,
        createdById: adminId,
        ...baseDates,
      },
    });
    createdCompIds.push(compBoth.id);

    const compIndiv = await prisma.competition.create({
      data: {
        slug: compIndivSlug,
        title: `Indiv Only ${runId}`,
        description: 'Indiv only',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        minTeamSize: 1,
        maxTeamSize: 1,
        status: CompetitionStatus.PUBLISHED,
        createdById: adminId,
        ...baseDates,
      },
    });
    createdCompIds.push(compIndiv.id);

    const compCap = await prisma.competition.create({
      data: {
        slug: compCapSlug,
        title: `Cap 1 Team ${runId}`,
        description: 'Max 1 team',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.TEAM,
        minTeamSize: 2,
        maxTeamSize: 3,
        maxParticipants: 1,
        status: CompetitionStatus.PUBLISHED,
        createdById: adminId,
        ...baseDates,
      },
    });
    createdCompIds.push(compCap.id);

    // 1. Creation + mode validation + duplicate name
    await assert.rejects(
      () =>
        teamsService.createTeam(
          makeAuthUser(u0.id),
          compIndivSlug,
          { name: 'Wrong Mode' },
          insideWindow,
        ),
      BadRequestException,
    );

    const { team: teamA } = await teamsService.createTeam(
      makeAuthUser(u0.id),
      compTeamSlug,
      { name: `Alpha   Squad ${runId}` },
      insideWindow,
    );
    assert.equal(teamA.leaderId, u0.id);
    assert.equal(teamA.status, CompetitionTeamStatus.FORMING);

    await assert.rejects(
      () =>
        teamsService.createTeam(
          makeAuthUser(u1.id),
          compTeamSlug,
          { name: `alpha squad ${runId}` },
          insideWindow,
        ),
      ConflictException,
    );

    const { team: teamB } = await teamsService.createTeam(
      makeAuthUser(u3.id),
      compTeamSlug,
      { name: `Beta Squad ${runId}` },
      insideWindow,
    );

    // 2. Invitations & access control
    await assert.rejects(
      () =>
        teamsService.inviteMember(
          makeAuthUser(u1.id),
          compTeamSlug,
          teamA.id,
          { username: u2.username },
          insideWindow,
        ),
      ForbiddenException,
    );
    await assert.rejects(
      () =>
        teamsService.inviteMember(
          makeAuthUser(u0.id),
          compTeamSlug,
          teamA.id,
          { username: u0.username },
          insideWindow,
        ),
      BadRequestException,
    );

    // Invite u1 to both teamA and teamB
    const invA1 = await teamsService.inviteMember(
      makeAuthUser(u0.id),
      compTeamSlug,
      teamA.id,
      { username: u1.username },
      insideWindow,
    );
    assert.equal(invA1.member.status, CompetitionTeamMemberStatus.INVITED);

    // Duplicate active invite rejected
    await assert.rejects(
      () =>
        teamsService.inviteMember(
          makeAuthUser(u0.id),
          compTeamSlug,
          teamA.id,
          { username: u1.username },
          insideWindow,
        ),
      ConflictException,
    );

    await teamsService.inviteMember(
      makeAuthUser(u3.id),
      compTeamSlug,
      teamB.id,
      { username: u1.username },
      insideWindow,
    );

    // Access control on getTeamDetails
    await assert.rejects(
      () => controller.getTeamDetails(makeAuthUser(u5.id), compTeamSlug, teamA.id),
      ForbiddenException,
    );
    const invitedView = await controller.getTeamDetails(
      makeAuthUser(u1.id),
      compTeamSlug,
      teamA.id,
    );
    assert.equal(invitedView.data.viewerAccess, 'INVITED');
    assert.equal(invitedView.data.acceptedMembers, undefined);
    assert.equal(invitedView.data.myInvitation?.userId, u1.id);

    // u1 accepts teamA -> teamB invite automatically declined
    const acceptA1 = await teamsService.acceptInvite(
      makeAuthUser(u1.id),
      compTeamSlug,
      teamA.id,
      insideWindow,
    );
    assert.equal(acceptA1.member.status, CompetitionTeamMemberStatus.ACCEPTED);
    assert.equal(acceptA1.declinedCompetingInviteCount, 1);

    // teamB invite was declined
    await assert.rejects(
      () => teamsService.acceptInvite(makeAuthUser(u1.id), compTeamSlug, teamB.id, insideWindow),
      NotFoundException,
    );

    // Member view shows acceptedMembers and pendingInvites with allowlisted fields
    const memberView = await controller.getTeamDetails(makeAuthUser(u1.id), compTeamSlug, teamA.id);
    assert.equal(memberView.data.viewerAccess, 'MEMBER');
    assert.equal(memberView.data.acceptedMembers?.length, 2);

    // Invite u2 to teamA and decline, then re-invite and accept (preserves history + hits maxTeamSize 3)
    await teamsService.inviteMember(
      makeAuthUser(u0.id),
      compTeamSlug,
      teamA.id,
      { username: u2.username },
      insideWindow,
    );
    const declinedU2 = await teamsService.declineInvite(
      makeAuthUser(u2.id),
      compTeamSlug,
      teamA.id,
      insideWindow,
    );
    assert.equal(declinedU2.member.status, CompetitionTeamMemberStatus.DECLINED);

    await teamsService.inviteMember(
      makeAuthUser(u0.id),
      compTeamSlug,
      teamA.id,
      { username: u2.username },
      insideWindow,
    );
    await teamsService.acceptInvite(makeAuthUser(u2.id), compTeamSlug, teamA.id, insideWindow);
    const u2Rows = await prisma.competitionTeamMember.findMany({
      where: { teamId: teamA.id, userId: u2.id },
    });
    assert.equal(u2Rows.length, 2);

    // maxTeamSize = 3 reached -> inviting u4 fails
    await assert.rejects(
      () =>
        teamsService.inviteMember(
          makeAuthUser(u0.id),
          compTeamSlug,
          teamA.id,
          { username: u4.username },
          insideWindow,
        ),
      ConflictException,
    );

    // 3. Cross-mode conflict: u6 registers individually on compBoth, cannot be invited or accept
    await regService.registerIndividual(makeAuthUser(u6.id), compBothSlug, insideWindow);
    const { team: bothTeam } = await teamsService.createTeam(
      makeAuthUser(u4.id),
      compBothSlug,
      { name: `Cross Mode ${runId}` },
      insideWindow,
    );
    await assert.rejects(
      () =>
        teamsService.inviteMember(
          makeAuthUser(u4.id),
          compBothSlug,
          bothTeam.id,
          { username: u6.username },
          insideWindow,
        ),
      ConflictException,
    );
    // u4 is leader of bothTeam -> cannot register individually
    await assert.rejects(
      () => regService.registerIndividual(makeAuthUser(u4.id), compBothSlug, insideWindow),
      ConflictException,
    );

    // 4. Member leave, remove, and leadership transfer on FORMING teamA
    await assert.rejects(
      () => teamsService.leaveTeam(makeAuthUser(u0.id), compTeamSlug, teamA.id, insideWindow),
      ForbiddenException,
    );
    await assert.rejects(
      () =>
        teamsService.removeMember(makeAuthUser(u1.id), compTeamSlug, teamA.id, u2.id, insideWindow),
      ForbiddenException,
    );

    const leftU2 = await teamsService.leaveTeam(
      makeAuthUser(u2.id),
      compTeamSlug,
      teamA.id,
      insideWindow,
    );
    assert.equal(leftU2.member.status, CompetitionTeamMemberStatus.LEFT);

    // Re-invite u2, accept, then leader removes u2
    await teamsService.inviteMember(
      makeAuthUser(u0.id),
      compTeamSlug,
      teamA.id,
      { username: u2.username },
      insideWindow,
    );
    await teamsService.acceptInvite(makeAuthUser(u2.id), compTeamSlug, teamA.id, insideWindow);
    const removedU2 = await teamsService.removeMember(
      makeAuthUser(u0.id),
      compTeamSlug,
      teamA.id,
      u2.id,
      insideWindow,
    );
    assert.equal(removedU2.member.status, CompetitionTeamMemberStatus.REMOVED);

    // Transfer leadership from u0 to u1
    await assert.rejects(
      () =>
        teamsService.transferLeadership(
          makeAuthUser(u0.id),
          compTeamSlug,
          teamA.id,
          { targetUserId: u2.id },
          insideWindow,
        ),
      BadRequestException,
    );

    const transferred = await teamsService.transferLeadership(
      makeAuthUser(u0.id),
      compTeamSlug,
      teamA.id,
      { targetUserId: u1.id },
      insideWindow,
    );
    assert.equal(transferred.team.leaderId, u1.id);

    // Concurrent leadership transfer safety (u1 transfers back to u0 while another attempt fails)
    const transferRace = await Promise.allSettled([
      teamsService.transferLeadership(
        makeAuthUser(u1.id),
        compTeamSlug,
        teamA.id,
        { targetUserId: u0.id },
        insideWindow,
      ),
      teamsService.transferLeadership(
        makeAuthUser(u1.id),
        compTeamSlug,
        teamA.id,
        { targetUserId: u0.id },
        insideWindow,
      ),
    ]);
    assert.equal(transferRace.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(transferRace.filter((r) => r.status === 'rejected').length, 1);

    // 5. Team registration (minTeamSize = 2)
    // teamB only has 1 member (u3) -> fails minTeamSize
    await assert.rejects(
      () => teamsService.registerTeam(makeAuthUser(u3.id), compTeamSlug, teamB.id, insideWindow),
      BadRequestException,
    );

    // teamA has u0 (LEADER) and u1 (MEMBER) -> succeeds
    const regTeamA = await teamsService.registerTeam(
      makeAuthUser(u0.id),
      compTeamSlug,
      teamA.id,
      insideWindow,
    );
    assert.equal(regTeamA.team.status, CompetitionTeamStatus.REGISTERED);
    assert.equal(regTeamA.registration.registrationType, CompetitionRegistrationType.TEAM);

    // Registered team roster is frozen (cannot leave, remove, or transfer leadership)
    await assert.rejects(
      () => teamsService.leaveTeam(makeAuthUser(u1.id), compTeamSlug, teamA.id, insideWindow),
      ConflictException,
    );
    await assert.rejects(
      () =>
        teamsService.removeMember(makeAuthUser(u0.id), compTeamSlug, teamA.id, u1.id, insideWindow),
      ConflictException,
    );
    await assert.rejects(
      () =>
        teamsService.transferLeadership(
          makeAuthUser(u0.id),
          compTeamSlug,
          teamA.id,
          { targetUserId: u1.id },
          insideWindow,
        ),
      ConflictException,
    );

    // Duplicate team registration rejected
    await assert.rejects(
      () => teamsService.registerTeam(makeAuthUser(u0.id), compTeamSlug, teamA.id, insideWindow),
      ConflictException,
    );

    // 6. Concurrent capacity exhaustion on compCap (maxParticipants = 1, 2 teams race)
    const { team: capTeam1 } = await teamsService.createTeam(
      makeAuthUser(u0.id),
      compCapSlug,
      { name: `Cap One ${runId}` },
      insideWindow,
    );
    await teamsService.inviteMember(
      makeAuthUser(u0.id),
      compCapSlug,
      capTeam1.id,
      { username: u1.username },
      insideWindow,
    );
    await teamsService.acceptInvite(makeAuthUser(u1.id), compCapSlug, capTeam1.id, insideWindow);

    const { team: capTeam2 } = await teamsService.createTeam(
      makeAuthUser(u2.id),
      compCapSlug,
      { name: `Cap Two ${runId}` },
      insideWindow,
    );
    await teamsService.inviteMember(
      makeAuthUser(u2.id),
      compCapSlug,
      capTeam2.id,
      { username: u3.username },
      insideWindow,
    );
    await teamsService.acceptInvite(makeAuthUser(u3.id), compCapSlug, capTeam2.id, insideWindow);

    const capRace = await Promise.allSettled([
      teamsService.registerTeam(makeAuthUser(u0.id), compCapSlug, capTeam1.id, insideWindow),
      teamsService.registerTeam(makeAuthUser(u2.id), compCapSlug, capTeam2.id, insideWindow),
    ]);
    assert.equal(capRace.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(capRace.filter((r) => r.status === 'rejected').length, 1);

    const winningCapTeamId = capRace.find((r) => r.status === 'fulfilled').value.team.id;
    const winningLeaderId = winningCapTeamId === capTeam1.id ? u0.id : u2.id;
    const losingCapTeamId = winningCapTeamId === capTeam1.id ? capTeam2.id : capTeam1.id;
    const losingLeaderId = losingCapTeamId === capTeam1.id ? u0.id : u2.id;

    // Withdrawal at/after registrationEnd rejected
    await assert.rejects(
      () =>
        teamsService.withdrawTeam(
          makeAuthUser(winningLeaderId),
          compCapSlug,
          winningCapTeamId,
          {},
          regEnd,
        ),
      ConflictException,
    );

    // Successful withdrawal before registrationEnd releases slot -> losing team can now register
    const withdrawnCap = await teamsService.withdrawTeam(
      makeAuthUser(winningLeaderId),
      compCapSlug,
      winningCapTeamId,
      { reason: 'Withdrawing from cap test' },
      insideWindow,
    );
    assert.equal(withdrawnCap.team.status, CompetitionTeamStatus.WITHDRAWN);
    assert.equal(withdrawnCap.registration.status, CompetitionRegistrationStatus.WITHDRAWN);

    const nowRegistered = await teamsService.registerTeam(
      makeAuthUser(losingLeaderId),
      compCapSlug,
      losingCapTeamId,
      insideWindow,
    );
    assert.equal(nowRegistered.team.status, CompetitionTeamStatus.REGISTERED);

    // Audit log check & rollback on audit failure
    const auditLogs = await prisma.competitionTeamAuditLog.findMany({
      where: { teamId: teamA.id },
      orderBy: { createdAt: 'asc' },
    });
    assert.equal(
      auditLogs.some((a) => a.action === CompetitionTeamAuditAction.TEAM_CREATED),
      true,
    );
    assert.equal(
      auditLogs.some((a) => a.action === CompetitionTeamAuditAction.LEADERSHIP_TRANSFERRED),
      true,
    );
    assert.equal(
      auditLogs.some((a) => a.action === CompetitionTeamAuditAction.TEAM_REGISTERED),
      true,
    );

    const failingPrisma = new Proxy(prisma, {
      get(target, prop) {
        if (prop === '$transaction') {
          return async (cb) =>
            target.$transaction(async (tx) => {
              const wrappedTx = new Proxy(tx, {
                get(txTarget, txProp) {
                  if (txProp === 'competitionTeamAuditLog') {
                    return {
                      create: async () => {
                        throw new Error('Simulated audit failure');
                      },
                    };
                  }
                  return txTarget[txProp];
                },
              });
              return cb(wrappedTx);
            });
        }
        return target[prop];
      },
    });
    const rollbackTeamsService = new CompetitionsTeamsService(failingPrisma, eligibilityService);
    await assert.rejects(
      () =>
        rollbackTeamsService.createTeam(
          makeAuthUser(u5.id),
          compTeamSlug,
          { name: `Rollback Team ${runId}` },
          insideWindow,
        ),
      { message: 'Simulated audit failure' },
    );
    const rolledBackTeam = await prisma.competitionTeam.findFirst({
      where: { competitionId: compTeam.id, name: `Rollback Team ${runId}` },
    });
    assert.equal(rolledBackTeam, null);
  } finally {
    await prisma.competitionRegistration.deleteMany({
      where: { competitionId: { in: createdCompIds } },
    });
    await prisma.competition.deleteMany({
      where: { id: { in: createdCompIds } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [adminId, ...users.map((u) => u.id)] } },
    });
    await prisma.$disconnect();
  }
});

test('Live PostgreSQL team corrections: ACCEPTED+INVITED cap, concurrent invites, disqualified team member blocks, and REGISTERED leadership freeze', async () => {
  const prisma = new PrismaClient();
  await prisma.$connect();

  const eligibilityService = new CompetitionEligibilityService(prisma);
  const teamsService = new CompetitionsTeamsService(prisma, eligibilityService);

  const runId = crypto.randomBytes(4).toString('hex');
  const adminId = `tc_admin_${runId}`;
  const users = Array.from({ length: 6 }, (_, i) => ({
    id: `tc_u${i}_${runId}`,
    username: `tc_u${i}_${runId}`.slice(0, 30),
  }));
  const [u0, u1, u2, u3, u4, u5] = users;
  const compSlug = `tc-comp-${runId}`;
  let compId;

  const regStart = new Date('2028-09-01T10:00:00.000Z');
  const regEnd = new Date('2028-09-08T10:00:00.000Z');
  const insideWindow = new Date(regStart.getTime() + 60_000);

  try {
    const talentRole = await prisma.role.upsert({
      where: { name: UserRole.TALENT },
      update: {},
      create: { name: UserRole.TALENT, description: 'Talent role', isSystem: true },
    });

    await prisma.user.create({
      data: {
        id: adminId,
        fullName: 'Corrections Admin',
        email: `${adminId}@example.test`,
        passwordHash: 'hash',
        role: UserRole.ADMIN,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });

    for (const u of users) {
      await prisma.user.create({
        data: {
          id: u.id,
          fullName: `Talent ${u.username}`,
          email: `${u.id}@example.test`,
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
          userRoles: { create: [{ roleId: talentRole.id }] },
          userProfile: {
            create: {
              username: u.username,
              displayName: `Display ${u.username}`,
              commonStatus: OnboardingProgressState.COMPLETED,
            },
          },
          talentProfile: {
            create: { onboardingStatus: OnboardingProgressState.COMPLETED },
          },
        },
      });
    }

    const comp = await prisma.competition.create({
      data: {
        slug: compSlug,
        title: `Corrections Comp ${runId}`,
        description: 'Corrections test competition',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.TEAM,
        minTeamSize: 2,
        maxTeamSize: 3,
        status: CompetitionStatus.PUBLISHED,
        createdById: adminId,
        registrationStart: regStart,
        registrationEnd: regEnd,
        competitionStart: new Date('2028-09-02T10:00:00.000Z'),
        submissionEnd: new Date('2028-09-15T10:00:00.000Z'),
        judgingStart: new Date('2028-09-16T10:00:00.000Z'),
        judgingEnd: new Date('2028-09-20T10:00:00.000Z'),
        competitionEnd: new Date('2028-09-21T10:00:00.000Z'),
      },
    });
    compId = comp.id;

    // 1. Concurrent invitations cannot exceed maxTeamSize (3) when ACCEPTED (1) + INVITED are combined
    const { team: capTeam } = await teamsService.createTeam(
      makeAuthUser(u0.id),
      compSlug,
      { name: `Invite Cap ${runId}` },
      insideWindow,
    );

    const inviteRace = await Promise.allSettled([
      teamsService.inviteMember(
        makeAuthUser(u0.id),
        compSlug,
        capTeam.id,
        { username: u1.username },
        insideWindow,
      ),
      teamsService.inviteMember(
        makeAuthUser(u0.id),
        compSlug,
        capTeam.id,
        { username: u2.username },
        insideWindow,
      ),
      teamsService.inviteMember(
        makeAuthUser(u0.id),
        compSlug,
        capTeam.id,
        { username: u3.username },
        insideWindow,
      ),
    ]);
    assert.equal(inviteRace.filter((r) => r.status === 'fulfilled').length, 2);
    assert.equal(inviteRace.filter((r) => r.status === 'rejected').length, 1);

    // Sequential 4th invite also blocked
    await assert.rejects(
      () =>
        teamsService.inviteMember(
          makeAuthUser(u0.id),
          compSlug,
          capTeam.id,
          { username: u4.username },
          insideWindow,
        ),
      ConflictException,
    );

    // 2. Disqualified team member cannot accept another invite or register another team
    const { team: disqTeam } = await teamsService.createTeam(
      makeAuthUser(u4.id),
      compSlug,
      { name: `Disq Team ${runId}` },
      insideWindow,
    );
    const { team: otherTeam } = await teamsService.createTeam(
      makeAuthUser(u3.id),
      compSlug,
      { name: `Other Team ${runId}` },
      insideWindow,
    );

    // Invite u5 to both disqTeam and otherTeam before u5 accepts disqTeam;
    // Note: accepting disqTeam auto-declines otherTeam's invite, so we create a fresh INVITED row
    // or test via disqTeam disqualification -> inviteMember/createTeam/acceptInvite:
    await teamsService.inviteMember(
      makeAuthUser(u4.id),
      compSlug,
      disqTeam.id,
      { username: u5.username },
      insideWindow,
    );
    await teamsService.acceptInvite(makeAuthUser(u5.id), compSlug, disqTeam.id, insideWindow);
    await teamsService.registerTeam(makeAuthUser(u4.id), compSlug, disqTeam.id, insideWindow);

    // Disqualify disqTeam's registration
    await prisma.competitionRegistration.updateMany({
      where: { competitionId: compId, teamId: disqTeam.id },
      data: { status: CompetitionRegistrationStatus.DISQUALIFIED },
    });

    // Seed an INVITED row on otherTeam for u5 (e.g. from before) and verify acceptInvite throws ForbiddenException
    await prisma.competitionTeamMember.create({
      data: {
        teamId: otherTeam.id,
        competitionId: compId,
        userId: u5.id,
        role: CompetitionTeamMemberRole.MEMBER,
        status: CompetitionTeamMemberStatus.INVITED,
        invitedById: u3.id,
      },
    });
    await assert.rejects(
      () => teamsService.acceptInvite(makeAuthUser(u5.id), compSlug, otherTeam.id, insideWindow),
      ForbiddenException,
    );

    // A team that itself has a DISQUALIFIED registration cannot register again even if set to FORMING
    await prisma.competitionTeam.update({
      where: { id: disqTeam.id },
      data: { status: CompetitionTeamStatus.FORMING },
    });
    await assert.rejects(
      () => teamsService.registerTeam(makeAuthUser(u4.id), compSlug, disqTeam.id, insideWindow),
      ForbiddenException,
    );

    // u5 (ACCEPTED member of DISQUALIFIED disqTeam) cannot create a new team or be invited to another team
    await assert.rejects(
      () =>
        teamsService.createTeam(
          makeAuthUser(u5.id),
          compSlug,
          { name: `Disq Member New Team ${runId}` },
          insideWindow,
        ),
      ForbiddenException,
    );
    await assert.rejects(
      () =>
        teamsService.inviteMember(
          makeAuthUser(u3.id),
          compSlug,
          otherTeam.id,
          { username: u4.username },
          insideWindow,
        ),
      ForbiddenException,
    );
  } finally {
    if (compId) {
      await prisma.competitionRegistration.deleteMany({ where: { competitionId: compId } });
      await prisma.competition.deleteMany({ where: { id: compId } });
    }
    await prisma.user.deleteMany({
      where: { id: { in: [adminId, ...users.map((u) => u.id)] } },
    });
    await prisma.$disconnect();
  }
});

test('Live PostgreSQL withdrawn team lifecycle: leave, remove, leadership transfer, pending invite decline, and re-participation', async () => {
  const prisma = new PrismaClient();
  await prisma.$connect();

  const eligibilityService = new CompetitionEligibilityService(prisma);
  const regService = new CompetitionsRegistrationService(prisma, eligibilityService);
  const teamsService = new CompetitionsTeamsService(prisma, eligibilityService);

  const runId = crypto.randomBytes(4).toString('hex');
  const adminId = `wd_admin_${runId}`;
  const users = Array.from({ length: 6 }, (_, i) => ({
    id: `wd_u${i}_${runId}`,
    username: `wd_u${i}_${runId}`.slice(0, 30),
  }));
  const [u0, u1, u2, u3, u4, u5] = users;
  const compSlug = `wd-comp-${runId}`;
  let compId;

  const regStart = new Date('2028-11-01T10:00:00.000Z');
  const regEnd = new Date('2028-11-08T10:00:00.000Z');
  const insideWindow = new Date(regStart.getTime() + 60_000);

  try {
    const talentRole = await prisma.role.upsert({
      where: { name: UserRole.TALENT },
      update: {},
      create: { name: UserRole.TALENT, description: 'Talent role', isSystem: true },
    });

    await prisma.user.create({
      data: {
        id: adminId,
        fullName: 'Withdraw Admin',
        email: `${adminId}@example.test`,
        passwordHash: 'hash',
        role: UserRole.ADMIN,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });

    for (const u of users) {
      await prisma.user.create({
        data: {
          id: u.id,
          fullName: `Talent ${u.username}`,
          email: `${u.id}@example.test`,
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
          userRoles: { create: [{ roleId: talentRole.id }] },
          userProfile: {
            create: {
              username: u.username,
              displayName: `Display ${u.username}`,
              commonStatus: OnboardingProgressState.COMPLETED,
            },
          },
          talentProfile: {
            create: { onboardingStatus: OnboardingProgressState.COMPLETED },
          },
        },
      });
    }

    const comp = await prisma.competition.create({
      data: {
        slug: compSlug,
        title: `Withdrawn Team Comp ${runId}`,
        description: 'Withdrawn team lifecycle test',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.BOTH,
        minTeamSize: 2,
        maxTeamSize: 5,
        maxParticipants: 2,
        status: CompetitionStatus.PUBLISHED,
        createdById: adminId,
        registrationStart: regStart,
        registrationEnd: regEnd,
        competitionStart: new Date('2028-11-02T10:00:00.000Z'),
        submissionEnd: new Date('2028-11-15T10:00:00.000Z'),
        judgingStart: new Date('2028-11-16T10:00:00.000Z'),
        judgingEnd: new Date('2028-11-20T10:00:00.000Z'),
        competitionEnd: new Date('2028-11-21T10:00:00.000Z'),
      },
    });
    compId = comp.id;

    // Create team with u0 (leader), u1, u2, u3 ACCEPTED, and u4 INVITED
    const { team: wdTeam } = await teamsService.createTeam(
      makeAuthUser(u0.id),
      compSlug,
      { name: `Withdraw Team ${runId}` },
      insideWindow,
    );
    for (const member of [u1, u2, u3, u4]) {
      await teamsService.inviteMember(
        makeAuthUser(u0.id),
        compSlug,
        wdTeam.id,
        { username: member.username },
        insideWindow,
      );
    }
    for (const acceptedMember of [u1, u2, u3]) {
      await teamsService.acceptInvite(
        makeAuthUser(acceptedMember.id),
        compSlug,
        wdTeam.id,
        insideWindow,
      );
    }

    await teamsService.registerTeam(makeAuthUser(u0.id), compSlug, wdTeam.id, insideWindow);

    // Withdraw team -> team & registration WITHDRAWN, capacity released, pending invite (u4) DECLINED
    const withdrawn = await teamsService.withdrawTeam(
      makeAuthUser(u0.id),
      compSlug,
      wdTeam.id,
      { reason: 'Changing participation plan' },
      insideWindow,
    );
    assert.equal(withdrawn.team.status, CompetitionTeamStatus.WITHDRAWN);
    assert.equal(withdrawn.registration.status, CompetitionRegistrationStatus.WITHDRAWN);

    const u4Invite = await prisma.competitionTeamMember.findFirstOrThrow({
      where: { teamId: wdTeam.id, userId: u4.id },
      select: { status: true },
    });
    assert.equal(u4Invite.status, CompetitionTeamMemberStatus.DECLINED);

    // Withdrawn team cannot invite, accept invites, or register again
    await assert.rejects(
      () =>
        teamsService.inviteMember(
          makeAuthUser(u0.id),
          compSlug,
          wdTeam.id,
          { username: u5.username },
          insideWindow,
        ),
      ConflictException,
    );
    await assert.rejects(
      () => teamsService.acceptInvite(makeAuthUser(u4.id), compSlug, wdTeam.id, insideWindow),
      ConflictException,
    );
    await assert.rejects(
      () => teamsService.registerTeam(makeAuthUser(u0.id), compSlug, wdTeam.id, insideWindow),
      ConflictException,
    );

    // Non-leader u1 leaves withdrawn team -> can register individually in BOTH competition
    const leftU1 = await teamsService.leaveTeam(
      makeAuthUser(u1.id),
      compSlug,
      wdTeam.id,
      insideWindow,
    );
    assert.equal(leftU1.member.status, CompetitionTeamMemberStatus.LEFT);
    const indivU1 = await regService.registerIndividual(
      makeAuthUser(u1.id),
      compSlug,
      insideWindow,
    );
    assert.equal(indivU1.registration.status, CompetitionRegistrationStatus.REGISTERED);

    // Leader u0 removes u2 from withdrawn team -> u2 can create another team
    const removedU2 = await teamsService.removeMember(
      makeAuthUser(u0.id),
      compSlug,
      wdTeam.id,
      u2.id,
      insideWindow,
    );
    assert.equal(removedU2.member.status, CompetitionTeamMemberStatus.REMOVED);
    const { team: newTeamU2 } = await teamsService.createTeam(
      makeAuthUser(u2.id),
      compSlug,
      { name: `Fresh Team ${runId}` },
      insideWindow,
    );
    assert.equal(newTeamU2.leaderId, u2.id);

    // Leader u0 transfers leadership to u3 on withdrawn team -> u0 can now leave
    const transferred = await teamsService.transferLeadership(
      makeAuthUser(u0.id),
      compSlug,
      wdTeam.id,
      { targetUserId: u3.id },
      insideWindow,
    );
    assert.equal(transferred.team.leaderId, u3.id);

    const leftU0 = await teamsService.leaveTeam(
      makeAuthUser(u0.id),
      compSlug,
      wdTeam.id,
      insideWindow,
    );
    assert.equal(leftU0.member.status, CompetitionTeamMemberStatus.LEFT);

    // Capacity was released: newTeamU2 (with u4) can register as 2nd slot (u1 individual + newTeamU2)
    await teamsService.inviteMember(
      makeAuthUser(u2.id),
      compSlug,
      newTeamU2.id,
      { username: u4.username },
      insideWindow,
    );
    await teamsService.acceptInvite(makeAuthUser(u4.id), compSlug, newTeamU2.id, insideWindow);
    const regNewTeam = await teamsService.registerTeam(
      makeAuthUser(u2.id),
      compSlug,
      newTeamU2.id,
      insideWindow,
    );
    assert.equal(regNewTeam.team.status, CompetitionTeamStatus.REGISTERED);

    // Roster changes on withdrawn team are rejected at/after registrationEnd
    await assert.rejects(
      () =>
        teamsService.transferLeadership(
          makeAuthUser(u3.id),
          compSlug,
          wdTeam.id,
          { targetUserId: u3.id },
          regEnd,
        ),
      ConflictException,
    );
    await assert.rejects(
      () => teamsService.leaveTeam(makeAuthUser(u3.id), compSlug, wdTeam.id, regEnd),
      ConflictException,
    );
    await assert.rejects(
      () => teamsService.removeMember(makeAuthUser(u3.id), compSlug, wdTeam.id, u3.id, regEnd),
      ConflictException,
    );
  } finally {
    if (compId) {
      await prisma.competitionRegistration.deleteMany({ where: { competitionId: compId } });
      await prisma.competition.deleteMany({ where: { id: compId } });
    }
    await prisma.user.deleteMany({
      where: { id: { in: [adminId, ...users.map((u) => u.id)] } },
    });
    await prisma.$disconnect();
  }
});

test('Live PostgreSQL pending team invitation revocation: auth, deadline, status, capacity, stale invite, and concurrency', async () => {
  const { PrismaClient, CompetitionParticipationMode, CompetitionStatus, CompetitionTeamAuditAction, CompetitionTeamMemberStatus, UserRole } = await import('@prisma/client');
  const { PrismaService } = await import('../dist/prisma/prisma.service.js');
  const { CompetitionEligibilityService } = await import(
    '../dist/competitions/competition-eligibility.service.js'
  );
  const { CompetitionsTeamsService } = await import(
    '../dist/competitions/competitions-teams.service.js'
  );

  const prisma = new PrismaService();
  const eligibilityService = new CompetitionEligibilityService(prisma);
  const teamsService = new CompetitionsTeamsService(prisma, eligibilityService);

  const runId = crypto.randomBytes(4).toString('hex');
  const adminId = `revoke_admin_${runId}`;
  const users = Array.from({ length: 4 }, (_, i) => ({
    id: `revoke_u${i}_${runId}`,
    email: `revoke_u${i}_${runId}@talenthunt.test`,
    username: `revoke_u${i}_${runId}`,
  }));

  const makeAuthUser = (userId) => ({
    id: userId,
    email: `${userId}@talenthunt.test`,
    role: UserRole.TALENT,
    roles: [UserRole.TALENT],
    permissions: ['competition:participate'],
  });

  const now = Date.now();
  const regStart = new Date(now - 2 * 3_600_000);
  const regEnd = new Date(now + 4 * 3_600_000);
  const compStart = new Date(now + 1 * 3_600_000);
  const subEnd = new Date(now + 8 * 3_600_000);
  const judgStart = new Date(now + 9 * 3_600_000);
  const judgEnd = new Date(now + 12 * 3_600_000);
  const compEnd = new Date(now + 13 * 3_600_000);
  const insideWindow = new Date(now);
  const compSlug = `revoke-comp-${runId}`;

  let compId = null;

  try {
    await prisma.$connect();

    const talentRole = await prisma.role.upsert({
      where: { name: UserRole.TALENT },
      update: {},
      create: {
        name: UserRole.TALENT,
        description: 'Talent role',
        isSystem: true,
      },
    });

    await prisma.user.create({
      data: {
        id: adminId,
        email: `${adminId}@talenthunt.test`,
        passwordHash: 'hash',
        fullName: 'Revoke Admin',
        role: UserRole.ADMIN,
        emailVerified: true,
      },
    });
    for (const u of users) {
      await prisma.user.create({
        data: {
          id: u.id,
          email: u.email,
          passwordHash: 'hash',
          fullName: `User ${u.id}`,
          role: UserRole.TALENT,
          status: 'ACTIVE',
          emailVerified: true,
          userRoles: {
            create: {
              roleId: talentRole.id,
            },
          },
          userProfile: {
            create: {
              username: u.username,
              displayName: `Display ${u.id}`,
              commonStatus: 'COMPLETED',
            },
          },
          talentProfile: {
            create: {
              onboardingStatus: 'COMPLETED',
            },
          },
        },
      });
    }

    const comp = await prisma.competition.create({
      data: {
        slug: compSlug,
        title: `Revoke Comp ${runId}`,
        description: 'Testing pending invite revocation.',
        rules: 'Team rules.',
        status: CompetitionStatus.PUBLISHED,
        participationMode: CompetitionParticipationMode.TEAM,
        minTeamSize: 2,
        maxTeamSize: 2,
        registrationStart: regStart,
        registrationEnd: regEnd,
        competitionStart: compStart,
        submissionEnd: subEnd,
        judgingStart: judgStart,
        judgingEnd: judgEnd,
        competitionEnd: compEnd,
        publishedAt: regStart,
        createdById: adminId,
      },
    });
    compId = comp.id;

    const [u0, u1, u2] = users;
    const { team } = await teamsService.createTeam(
      makeAuthUser(u0.id),
      compSlug,
      { name: `Revoke Squad ${runId}` },
      insideWindow,
    );

    // Fill maxTeamSize (2): u0 (LEADER ACCEPTED) + u1 (INVITED)
    const inviteU1 = await teamsService.inviteMember(
      makeAuthUser(u0.id),
      compSlug,
      team.id,
      { username: u1.username },
      insideWindow,
    );

    // Capacity is full (1 ACCEPTED + 1 INVITED = 2) -> u2 invite fails
    await assert.rejects(
      () =>
        teamsService.inviteMember(
          makeAuthUser(u0.id),
          compSlug,
          team.id,
          { username: u2.username },
          insideWindow,
        ),
      ConflictException,
    );

    // Non-leader cannot revoke
    await assert.rejects(
      () =>
        teamsService.revokeInvite(
          makeAuthUser(u1.id),
          compSlug,
          team.id,
          inviteU1.member.id,
          insideWindow,
        ),
      ForbiddenException,
    );

    // Deadline check: now >= registrationEnd rejected
    await assert.rejects(
      () =>
        teamsService.revokeInvite(
          makeAuthUser(u0.id),
          compSlug,
          team.id,
          inviteU1.member.id,
          regEnd,
        ),
      ConflictException,
    );

    // Leader revokes u1's pending invite -> REMOVED, audit logged, capacity freed
    const revokedU1 = await teamsService.revokeInvite(
      makeAuthUser(u0.id),
      compSlug,
      team.id,
      inviteU1.member.id,
      insideWindow,
    );
    assert.equal(revokedU1.member.status, CompetitionTeamMemberStatus.REMOVED);
    assert.ok(revokedU1.member.removedAt);

    const revokeLog = await prisma.competitionTeamAuditLog.findFirstOrThrow({
      where: {
        teamId: team.id,
        targetUserId: u1.id,
        action: CompetitionTeamAuditAction.MEMBER_REMOVED,
      },
      orderBy: { createdAt: 'desc' },
    });
    assert.deepEqual(revokeLog.metadata, {
      reason: 'INVITE_REVOKED',
      memberId: inviteU1.member.id,
    });

    // Re-invite u1 (creates a new memberId) -> succeeds; stale old memberId cannot revoke newer invite
    const reInvitedU1 = await teamsService.inviteMember(
      makeAuthUser(u0.id),
      compSlug,
      team.id,
      { username: u1.username },
      insideWindow,
    );
    assert.notEqual(reInvitedU1.member.id, inviteU1.member.id);

    await assert.rejects(
      () =>
        teamsService.revokeInvite(
          makeAuthUser(u0.id),
          compSlug,
          team.id,
          inviteU1.member.id,
          insideWindow,
        ),
      ConflictException,
    );
    const newerRow = await prisma.competitionTeamMember.findUniqueOrThrow({
      where: { id: reInvitedU1.member.id },
      select: { status: true },
    });
    assert.equal(newerRow.status, CompetitionTeamMemberStatus.INVITED);

    // Concurrent accept vs revoke: exactly one succeeds
    const [acceptRes, revokeRes] = await Promise.allSettled([
      teamsService.acceptInvite(makeAuthUser(u1.id), compSlug, team.id, insideWindow),
      teamsService.revokeInvite(
        makeAuthUser(u0.id),
        compSlug,
        team.id,
        reInvitedU1.member.id,
        insideWindow,
      ),
    ]);
    const outcomes = [acceptRes.status, revokeRes.status].sort();
    assert.deepEqual(outcomes, ['fulfilled', 'rejected']);

    // If revoked won, re-invite u2 and accept so we can test REGISTERED team rejection; if accept won, u1 is ACCEPTED
    const currentU1 = await prisma.competitionTeamMember.findUniqueOrThrow({
      where: { id: reInvitedU1.member.id },
      select: { status: true },
    });
    if (currentU1.status === CompetitionTeamMemberStatus.ACCEPTED) {
      // Cannot revoke an ACCEPTED member via revokeInvite
      await assert.rejects(
        () =>
          teamsService.revokeInvite(
            makeAuthUser(u0.id),
            compSlug,
            team.id,
            reInvitedU1.member.id,
            insideWindow,
          ),
        ConflictException,
      );
    } else {
      const invU2 = await teamsService.inviteMember(
        makeAuthUser(u0.id),
        compSlug,
        team.id,
        { username: u2.username },
        insideWindow,
      );
      await teamsService.acceptInvite(makeAuthUser(u2.id), compSlug, team.id, insideWindow);
      await assert.rejects(
        () =>
          teamsService.revokeInvite(
            makeAuthUser(u0.id),
            compSlug,
            team.id,
            invU2.member.id,
            insideWindow,
          ),
        ConflictException,
      );
    }

    // Register team -> REGISTERED team cannot revoke
    await teamsService.registerTeam(makeAuthUser(u0.id), compSlug, team.id, insideWindow);
    await assert.rejects(
      () =>
        teamsService.revokeInvite(
          makeAuthUser(u0.id),
          compSlug,
          team.id,
          reInvitedU1.member.id,
          insideWindow,
        ),
      ConflictException,
    );
  } finally {
    if (compId) {
      await prisma.competitionRegistration.deleteMany({ where: { competitionId: compId } });
      await prisma.competition.deleteMany({ where: { id: compId } });
    }
    await prisma.user.deleteMany({
      where: { id: { in: [adminId, ...users.map((u) => u.id)] } },
    });
    await prisma.$disconnect();
  }
});
