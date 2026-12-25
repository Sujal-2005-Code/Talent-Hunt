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
  CompetitionTeamMemberRole,
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
  OnboardingProgressState,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { CompetitionEligibilityService } from '../dist/competitions/competition-eligibility.service.js';
import { CompetitionsRegistrationController } from '../dist/competitions/competitions-registration.controller.js';
import { CompetitionsRegistrationService } from '../dist/competitions/competitions-registration.service.js';
import { WithdrawCompetitionDto } from '../dist/competitions/dto/withdraw-competition.dto.js';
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

test('Registration RBAC guard & WithdrawCompetitionDto validation', async () => {
  const reflector = new Reflector();
  const guard = new RbacGuard(reflector, new RbacService({}));
  const handler = CompetitionsRegistrationController.prototype.registerIndividual;

  const makeCtx = (authUser) => ({
    getHandler: () => handler,
    getClass: () => CompetitionsRegistrationController,
    switchToHttp: () => ({ getRequest: () => ({ authUser }) }),
  });

  assert.throws(() => guard.canActivate(makeCtx(undefined)), UnauthorizedException);
  for (const role of [UserRole.RECRUITER, UserRole.JUDGE, UserRole.ADMIN, UserRole.MODERATOR]) {
    assert.throws(
      () => guard.canActivate(makeCtx(makeAuthUser(`u_${role}`, [role]))),
      ForbiddenException,
    );
  }
  assert.equal(guard.canActivate(makeCtx(makeAuthUser('u_talent', [UserRole.TALENT]))), true);

  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  const valid = await pipe.transform(
    { reason: '  Schedule conflict  ' },
    { type: 'body', metatype: WithdrawCompetitionDto },
  );
  assert.equal(valid.reason, 'Schedule conflict');

  await assert.rejects(
    () =>
      pipe.transform(
        { reason: 'x'.repeat(301) },
        { type: 'body', metatype: WithdrawCompetitionDto },
      ),
    BadRequestException,
  );
});

test('Live PostgreSQL individual registration, eligibility, boundaries, capacity, withdrawal, and concurrency', async () => {
  const prisma = new PrismaClient();
  await prisma.$connect();

  const eligibilityService = new CompetitionEligibilityService(prisma);
  const service = new CompetitionsRegistrationService(prisma, eligibilityService);
  const controller = new CompetitionsRegistrationController(service);

  const runId = crypto.randomBytes(4).toString('hex');
  const adminId = `ind_admin_${runId}`;
  const talentIds = Array.from({ length: 6 }, (_, i) => `ind_t${i}_${runId}`);
  const [t0, t1, t2, t3, t4, t5] = talentIds;

  const compIndivSlug = `indiv-open-${runId}`;
  const compBothSlug = `indiv-both-${runId}`;
  const compTeamSlug = `indiv-team-${runId}`;
  const compDraftSlug = `indiv-draft-${runId}`;
  const compSkillSlug = `indiv-skill-${runId}`;
  const compCapSlug = `indiv-cap-${runId}`;

  const createdCompIds = [];
  let skillReqId;
  let skillOtherId;
  let talentRoleId;

  const regStart = new Date('2028-07-01T10:00:00.000Z');
  const regEnd = new Date('2028-07-08T10:00:00.000Z');
  const baseDates = {
    registrationStart: regStart,
    registrationEnd: regEnd,
    competitionStart: new Date('2028-07-02T10:00:00.000Z'),
    submissionEnd: new Date('2028-07-15T10:00:00.000Z'),
    judgingStart: new Date('2028-07-16T10:00:00.000Z'),
    judgingEnd: new Date('2028-07-20T10:00:00.000Z'),
    competitionEnd: new Date('2028-07-21T10:00:00.000Z'),
  };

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

    const reqSkill = await prisma.skill.create({
      data: { slug: `ind-req-${runId}`, name: `Req Skill ${runId}`, isActive: true },
    });
    skillReqId = reqSkill.id;

    const otherSkill = await prisma.skill.create({
      data: { slug: `ind-other-${runId}`, name: `Other Skill ${runId}`, isActive: true },
    });
    skillOtherId = otherSkill.id;

    await prisma.user.create({
      data: {
        id: adminId,
        fullName: 'Indiv Admin',
        email: `${adminId}@example.test`,
        passwordHash: 'hash',
        role: UserRole.ADMIN,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });

    for (const tid of talentIds) {
      await prisma.user.create({
        data: {
          id: tid,
          fullName: `Talent ${tid}`,
          email: `${tid}@example.test`,
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
          userRoles: { create: [{ roleId: talentRoleId }] },
          userProfile: {
            create: {
              username: tid.slice(0, 30),
              commonStatus: OnboardingProgressState.COMPLETED,
            },
          },
          talentProfile: {
            create: {
              onboardingStatus: OnboardingProgressState.COMPLETED,
              skills: {
                create: [{ skillId: tid === t1 ? skillOtherId : skillReqId }],
              },
            },
          },
        },
      });
    }

    const compIndiv = await prisma.competition.create({
      data: {
        slug: compIndivSlug,
        title: `Indiv Open ${runId}`,
        description: 'Open individual competition',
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

    const compBoth = await prisma.competition.create({
      data: {
        slug: compBothSlug,
        title: `Both Mode ${runId}`,
        description: 'Both mode competition',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.BOTH,
        minTeamSize: 1,
        maxTeamSize: 3,
        status: CompetitionStatus.PUBLISHED,
        createdById: adminId,
        ...baseDates,
      },
    });
    createdCompIds.push(compBoth.id);

    const compTeam = await prisma.competition.create({
      data: {
        slug: compTeamSlug,
        title: `Team Only ${runId}`,
        description: 'Team only competition',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.TEAM,
        minTeamSize: 2,
        maxTeamSize: 4,
        status: CompetitionStatus.PUBLISHED,
        createdById: adminId,
        ...baseDates,
      },
    });
    createdCompIds.push(compTeam.id);

    const compDraft = await prisma.competition.create({
      data: {
        slug: compDraftSlug,
        title: `Draft ${runId}`,
        description: 'Draft',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.DRAFT,
        createdById: adminId,
        ...baseDates,
      },
    });
    createdCompIds.push(compDraft.id);

    const compSkill = await prisma.competition.create({
      data: {
        slug: compSkillSlug,
        title: `Skill Gated ${runId}`,
        description: 'Skill gated',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: adminId,
        ...baseDates,
        eligibleSkills: { create: [{ skillId: skillReqId }] },
      },
    });
    createdCompIds.push(compSkill.id);

    const compCap = await prisma.competition.create({
      data: {
        slug: compCapSlug,
        title: `Limited Cap ${runId}`,
        description: 'Capacity 2',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        maxParticipants: 2,
        status: CompetitionStatus.PUBLISHED,
        createdById: adminId,
        ...baseDates,
      },
    });
    createdCompIds.push(compCap.id);

    const insideWindow = new Date(regStart.getTime() + 60_000);

    // 1. Competition validation & UTC boundary checks
    await assert.rejects(
      () => service.registerIndividual(makeAuthUser(t0), compDraftSlug, insideWindow),
      NotFoundException,
    );
    await assert.rejects(
      () => service.registerIndividual(makeAuthUser(t0), compTeamSlug, insideWindow),
      BadRequestException,
    );
    await assert.rejects(
      () =>
        service.registerIndividual(
          makeAuthUser(t0),
          compIndivSlug,
          new Date(regStart.getTime() - 1),
        ),
      ConflictException,
    );
    await assert.rejects(
      () => service.registerIndividual(makeAuthUser(t0), compIndivSlug, regEnd),
      ConflictException,
    );

    // Exact registrationStart succeeds
    const atStart = await service.registerIndividual(makeAuthUser(t0), compIndivSlug, regStart);
    assert.equal(atStart.registration.status, CompetitionRegistrationStatus.REGISTERED);

    // Exact registrationEnd - 1ms succeeds on compBoth
    const beforeEnd = await service.registerIndividual(
      makeAuthUser(t0),
      compBothSlug,
      new Date(regEnd.getTime() - 1),
    );
    assert.equal(beforeEnd.registration.status, CompetitionRegistrationStatus.REGISTERED);

    // 2. Skill eligibility checks
    await assert.rejects(
      () => service.registerIndividual(makeAuthUser(t1), compSkillSlug, insideWindow),
      BadRequestException,
    );
    const skillOk = await service.registerIndividual(makeAuthUser(t0), compSkillSlug, insideWindow);
    assert.equal(skillOk.registration.status, CompetitionRegistrationStatus.REGISTERED);

    // 3. Eligibility failures (inactive, unverified, incomplete onboarding)
    await prisma.user.update({
      where: { id: t5 },
      data: { status: AccountStatus.SUSPENDED },
    });
    await assert.rejects(
      () => service.registerIndividual(makeAuthUser(t5), compIndivSlug, insideWindow),
      ForbiddenException,
    );

    await prisma.user.update({
      where: { id: t5 },
      data: { status: AccountStatus.ACTIVE, emailVerified: false },
    });
    await assert.rejects(
      () => service.registerIndividual(makeAuthUser(t5), compIndivSlug, insideWindow),
      ForbiddenException,
    );

    await prisma.user.update({ where: { id: t5 }, data: { emailVerified: true } });
    await prisma.userProfile.update({
      where: { userId: t5 },
      data: { commonStatus: OnboardingProgressState.IN_PROGRESS },
    });
    await assert.rejects(
      () => service.registerIndividual(makeAuthUser(t5), compIndivSlug, insideWindow),
      ForbiddenException,
    );

    await prisma.userProfile.update({
      where: { userId: t5 },
      data: { commonStatus: OnboardingProgressState.COMPLETED },
    });
    await prisma.talentProfile.update({
      where: { userId: t5 },
      data: { onboardingStatus: OnboardingProgressState.IN_PROGRESS },
    });
    await assert.rejects(
      () => service.registerIndividual(makeAuthUser(t5), compIndivSlug, insideWindow),
      ForbiddenException,
    );

    // 4. Duplicate registration & concurrent duplicate registration
    await assert.rejects(
      () => service.registerIndividual(makeAuthUser(t0), compIndivSlug, insideWindow),
      ConflictException,
    );

    const dupAttempts = await Promise.allSettled([
      service.registerIndividual(makeAuthUser(t2), compIndivSlug, insideWindow),
      service.registerIndividual(makeAuthUser(t2), compIndivSlug, insideWindow),
    ]);
    assert.equal(dupAttempts.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(dupAttempts.filter((r) => r.status === 'rejected').length, 1);

    // 5. Accepted team membership blocks individual registration
    const team = await prisma.competitionTeam.create({
      data: {
        competitionId: compBoth.id,
        name: `Team Block ${runId}`,
        normalizedName: `team-block-${runId}`,
        leaderId: t1,
        status: CompetitionTeamStatus.REGISTERED,
        members: {
          create: [
            {
              userId: t1,
              role: CompetitionTeamMemberRole.LEADER,
              status: CompetitionTeamMemberStatus.ACCEPTED,
              respondedAt: insideWindow,
            },
          ],
        },
        registrations: {
          create: [
            {
              registrationType: CompetitionRegistrationType.TEAM,
              status: CompetitionRegistrationStatus.REGISTERED,
            },
          ],
        },
      },
    });
    await assert.rejects(
      () => service.registerIndividual(makeAuthUser(t1), compBothSlug, insideWindow),
      ConflictException,
    );
    // Team registration cannot be withdrawn through individual endpoint
    await assert.rejects(
      () => service.withdrawIndividual(makeAuthUser(t1), compBothSlug, {}, insideWindow),
      NotFoundException,
    );
    assert.ok(team.id);

    // 6. Withdrawal, historical preservation, duplicate/closed withdrawal, and capacity release
    await assert.rejects(
      () => service.withdrawIndividual(makeAuthUser(t0), compIndivSlug, {}, regEnd),
      ConflictException,
    );

    const withdrawn = await service.withdrawIndividual(
      makeAuthUser(t0),
      compIndivSlug,
      { reason: 'Taking another track' },
      insideWindow,
    );
    assert.equal(withdrawn.registration.status, CompetitionRegistrationStatus.WITHDRAWN);
    assert.equal(withdrawn.registration.withdrawalReason, 'Taking another track');

    // Concurrent withdrawal: second attempt fails
    await assert.rejects(
      () => service.withdrawIndividual(makeAuthUser(t0), compIndivSlug, {}, insideWindow),
      NotFoundException,
    );

    // Re-registration after WITHDRAWN succeeds & preserves historical row
    const reReg = await service.registerIndividual(makeAuthUser(t0), compIndivSlug, insideWindow);
    assert.equal(reReg.registration.status, CompetitionRegistrationStatus.REGISTERED);
    const t0Rows = await prisma.competitionRegistration.findMany({
      where: { competitionId: compIndiv.id, userId: t0 },
    });
    assert.equal(t0Rows.length, 2);

    // 7. Concurrent capacity allocation (maxParticipants = 2, 5 concurrent users)
    const capAttempts = await Promise.allSettled([
      service.registerIndividual(makeAuthUser(t0), compCapSlug, insideWindow),
      service.registerIndividual(makeAuthUser(t1), compCapSlug, insideWindow),
      service.registerIndividual(makeAuthUser(t2), compCapSlug, insideWindow),
      service.registerIndividual(makeAuthUser(t3), compCapSlug, insideWindow),
      service.registerIndividual(makeAuthUser(t4), compCapSlug, insideWindow),
    ]);
    assert.equal(capAttempts.filter((r) => r.status === 'fulfilled').length, 2);
    assert.equal(capAttempts.filter((r) => r.status === 'rejected').length, 3);

    const winners = capAttempts
      .filter((r) => r.status === 'fulfilled')
      .map((r) => r.value.registration);
    const firstWinnerUserId = (
      await prisma.competitionRegistration.findUniqueOrThrow({
        where: { id: winners[0].id },
        select: { userId: true },
      })
    ).userId;
    const secondWinnerUserId = (
      await prisma.competitionRegistration.findUniqueOrThrow({
        where: { id: winners[1].id },
        select: { userId: true },
      })
    ).userId;

    // Disqualify first winner: cannot re-register AND still consumes capacity (1/2)
    await prisma.competitionRegistration.update({
      where: { id: winners[0].id },
      data: { status: CompetitionRegistrationStatus.DISQUALIFIED },
    });
    await assert.rejects(
      () => service.registerIndividual(makeAuthUser(firstWinnerUserId), compCapSlug, insideWindow),
      ForbiddenException,
    );

    // Withdraw second winner: releases 1 slot -> now 1/2 occupied (the DISQUALIFIED row)
    await service.withdrawIndividual(
      makeAuthUser(secondWinnerUserId),
      compCapSlug,
      {},
      insideWindow,
    );
    const remainingUser = [t0, t1, t2, t3, t4].find(
      (id) => id !== firstWinnerUserId && id !== secondWinnerUserId,
    );
    const fillSlot = await service.registerIndividual(
      makeAuthUser(remainingUser),
      compCapSlug,
      insideWindow,
    );
    assert.equal(fillSlot.registration.status, CompetitionRegistrationStatus.REGISTERED);

    // Now 2/2 occupied (1 DISQUALIFIED + 1 REGISTERED) -> next user blocked
    const anotherUser = [t0, t1, t2, t3, t4].find(
      (id) => id !== firstWinnerUserId && id !== secondWinnerUserId && id !== remainingUser,
    );
    await assert.rejects(
      () => service.registerIndividual(makeAuthUser(anotherUser), compCapSlug, insideWindow),
      ConflictException,
    );

    // 8. Personal registrations endpoint (including incoming pending team invitations)
    const formingTeam = await prisma.competitionTeam.create({
      data: {
        competitionId: compBoth.id,
        name: 'Pending Invite Squad',
        normalizedName: 'pending invite squad',
        leaderId: t0,
        status: 'FORMING',
      },
    });
    const pendingInvite = await prisma.competitionTeamMember.create({
      data: {
        teamId: formingTeam.id,
        competitionId: compBoth.id,
        userId: t2,
        role: 'MEMBER',
        status: 'INVITED',
        invitedById: t0,
      },
    });
    // Non-INVITED / other-user memberships must not appear in t2's incomingTeamInvitations
    await prisma.competitionTeamMember.create({
      data: {
        teamId: formingTeam.id,
        competitionId: compBoth.id,
        userId: t3,
        role: 'MEMBER',
        status: 'INVITED',
        invitedById: t0,
      },
    });

    const myRegs = await controller.getMyRegistrations(makeAuthUser(t1));
    assert.equal(myRegs.success, true);
    assert.equal(Array.isArray(myRegs.data.individualRegistrations), true);
    assert.equal(myRegs.data.teamMemberships.length, 1);
    assert.deepEqual(myRegs.data.incomingTeamInvitations, []);

    const t2Regs = await controller.getMyRegistrations(makeAuthUser(t2));
    assert.equal(t2Regs.success, true);
    assert.equal(t2Regs.data.incomingTeamInvitations.length, 1);
    assert.equal(t2Regs.data.incomingTeamInvitations[0].id, pendingInvite.id);
    assert.equal(t2Regs.data.incomingTeamInvitations[0].status, 'INVITED');
    assert.equal(t2Regs.data.incomingTeamInvitations[0].team.id, formingTeam.id);
    assert.equal(t2Regs.data.incomingTeamInvitations[0].team.name, 'Pending Invite Squad');
    assert.equal(t2Regs.data.incomingTeamInvitations[0].team.status, 'FORMING');
    assert.equal(t2Regs.data.incomingTeamInvitations[0].team.competition.slug, compBothSlug);
    assert.equal(typeof t2Regs.data.incomingTeamInvitations[0].invitedAt, 'string');
    assert.equal(
      typeof t2Regs.data.incomingTeamInvitations[0].team.competition.registrationEnd,
      'string',
    );

    // 9. Transaction rollback on failure leaves no partial registration
    const failingPrisma = new Proxy(prisma, {
      get(target, prop) {
        if (prop === '$transaction') {
          return async (cb) =>
            target.$transaction(async (tx) => {
              const wrappedTx = new Proxy(tx, {
                get(txTarget, txProp) {
                  if (txProp === 'competitionRegistration') {
                    return {
                      ...txTarget.competitionRegistration,
                      create: async () => {
                        throw new Error('Simulated DB write failure');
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
    const failingService = new CompetitionsRegistrationService(failingPrisma, eligibilityService);
    await assert.rejects(
      () => failingService.registerIndividual(makeAuthUser(t4), compIndivSlug, insideWindow),
      { message: 'Simulated DB write failure' },
    );
    const t4Count = await prisma.competitionRegistration.count({
      where: { competitionId: compIndiv.id, userId: t4 },
    });
    assert.equal(t4Count, 0);

    // 10. Accepted member of a DISQUALIFIED team receives 403 Forbidden on registerIndividual
    // and no extra registration row is created (while non-disqualified ACCEPTED team still returns 409)
    await prisma.competitionRegistration.updateMany({
      where: { competitionId: compBoth.id, teamId: team.id },
      data: { status: CompetitionRegistrationStatus.DISQUALIFIED },
    });
    await assert.rejects(
      () => service.registerIndividual(makeAuthUser(t1), compBothSlug, insideWindow),
      ForbiddenException,
    );
    const t1IndivCount = await prisma.competitionRegistration.count({
      where: {
        competitionId: compBoth.id,
        userId: t1,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
      },
    });
    assert.equal(t1IndivCount, 0);
  } finally {
    await prisma.competitionRegistration.deleteMany({
      where: { competitionId: { in: createdCompIds } },
    });
    await prisma.competition.deleteMany({
      where: { id: { in: createdCompIds } },
    });
    const skillIds = [skillReqId, skillOtherId].filter(Boolean);
    if (skillIds.length > 0) {
      await prisma.skill.deleteMany({ where: { id: { in: skillIds } } });
    }
    await prisma.user.deleteMany({
      where: { id: { in: [adminId, ...talentIds] } },
    });
    await prisma.$disconnect();
  }
});
