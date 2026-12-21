import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionTeamAuditAction,
  CompetitionTeamMemberRole,
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
  PrismaClient,
  UserRole,
} from '@prisma/client';

test('PostgreSQL CompetitionRegistration, CompetitionTeam, CompetitionTeamMember, and AuditLog integrity constraints', async () => {
  const prisma = new PrismaClient();
  await prisma.$connect();

  const runId = crypto.randomBytes(4).toString('hex');
  const adminId = `reg_admin_${runId}`;
  const user1Id = `reg_u1_${runId}`;
  const user2Id = `reg_u2_${runId}`;
  const user3Id = `reg_u3_${runId}`;
  const comp1Id = `reg_c1_${runId}`;
  const comp2Id = `reg_c2_${runId}`;

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const timeline = {
    registrationStart: new Date(now + 1 * day),
    registrationEnd: new Date(now + 7 * day),
    competitionStart: new Date(now + 2 * day),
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
          fullName: 'Reg Admin',
          email: `${adminId}@example.test`,
          passwordHash: 'hash_placeholder',
          role: UserRole.ADMIN,
          status: 'ACTIVE',
          emailVerified: true,
        },
        {
          id: user1Id,
          fullName: 'Talent One',
          email: `${user1Id}@example.test`,
          passwordHash: 'hash_placeholder',
          role: UserRole.TALENT,
          status: 'ACTIVE',
          emailVerified: true,
        },
        {
          id: user2Id,
          fullName: 'Talent Two',
          email: `${user2Id}@example.test`,
          passwordHash: 'hash_placeholder',
          role: UserRole.TALENT,
          status: 'ACTIVE',
          emailVerified: true,
        },
        {
          id: user3Id,
          fullName: 'Talent Three',
          email: `${user3Id}@example.test`,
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
          slug: `reg-comp1-${runId}`,
          title: `Reg Comp 1 ${runId}`,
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
          slug: `reg-comp2-${runId}`,
          title: `Reg Comp 2 ${runId}`,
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

    // 1. Valid individual registration
    const indivReg = await prisma.competitionRegistration.create({
      data: {
        competitionId: comp1Id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: user1Id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    assert.equal(indivReg.status, CompetitionRegistrationStatus.REGISTERED);

    // 5. Duplicate active individual registration rejected
    await assert.rejects(() =>
      prisma.competitionRegistration.create({
        data: {
          competitionId: comp1Id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: user1Id,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
      }),
    );

    // Team creation + audit log
    const team1 = await prisma.competitionTeam.create({
      data: {
        competitionId: comp1Id,
        name: `Alpha ${runId}`,
        normalizedName: `alpha-${runId}`,
        leaderId: user2Id,
        status: CompetitionTeamStatus.FORMING,
      },
    });

    const team2 = await prisma.competitionTeam.create({
      data: {
        competitionId: comp1Id,
        name: `Beta ${runId}`,
        normalizedName: `beta-${runId}`,
        leaderId: user3Id,
        status: CompetitionTeamStatus.FORMING,
      },
    });

    // Duplicate active team name in same competition rejected
    await assert.rejects(() =>
      prisma.competitionTeam.create({
        data: {
          competitionId: comp1Id,
          name: `ALPHA ${runId}`,
          normalizedName: `alpha-${runId}`,
          leaderId: user3Id,
          status: CompetitionTeamStatus.FORMING,
        },
      }),
    );

    // 1b. Valid team registration
    const teamReg = await prisma.competitionRegistration.create({
      data: {
        competitionId: comp1Id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: team1.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    assert.equal(teamReg.teamId, team1.id);

    // 6. Duplicate active team registration rejected
    await assert.rejects(() =>
      prisma.competitionRegistration.create({
        data: {
          competitionId: comp1Id,
          registrationType: CompetitionRegistrationType.TEAM,
          teamId: team1.id,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
      }),
    );

    // 7. Withdrawn team can have a new registration row later
    await prisma.competitionRegistration.update({
      where: { id: teamReg.id },
      data: {
        status: CompetitionRegistrationStatus.WITHDRAWN,
        withdrawnAt: new Date(),
        withdrawalReason: 'Roster adjustment',
      },
    });

    const teamReReg = await prisma.competitionRegistration.create({
      data: {
        competitionId: comp1Id,
        registrationType: CompetitionRegistrationType.TEAM,
        teamId: team1.id,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    assert.notEqual(teamReReg.id, teamReg.id);

    // 2. Invalid registration type / reference combinations rejected (CHECK constraint)
    await assert.rejects(() =>
      prisma.competitionRegistration.create({
        data: {
          competitionId: comp1Id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: null,
          teamId: team1.id,
        },
      }),
    );
    await assert.rejects(() =>
      prisma.competitionRegistration.create({
        data: {
          competitionId: comp1Id,
          registrationType: CompetitionRegistrationType.TEAM,
          userId: user2Id,
          teamId: null,
        },
      }),
    );
    await assert.rejects(() =>
      prisma.competitionRegistration.create({
        data: {
          competitionId: comp1Id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          userId: user2Id,
          teamId: team1.id,
        },
      }),
    );

    // 3. Team registration cannot reference a team from another competition (composite FK)
    await assert.rejects(() =>
      prisma.competitionRegistration.create({
        data: {
          competitionId: comp2Id,
          registrationType: CompetitionRegistrationType.TEAM,
          teamId: team1.id,
        },
      }),
    );

    // 4. Team member cannot reference a team from another competition (composite FK)
    await assert.rejects(() =>
      prisma.competitionTeamMember.create({
        data: {
          teamId: team1.id,
          competitionId: comp2Id,
          userId: user2Id,
          role: CompetitionTeamMemberRole.LEADER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
      }),
    );

    // Leader membership on team1
    await prisma.competitionTeamMember.create({
      data: {
        teamId: team1.id,
        competitionId: comp1Id,
        userId: user2Id,
        role: CompetitionTeamMemberRole.LEADER,
        status: CompetitionTeamMemberStatus.ACCEPTED,
        invitedById: user2Id,
        respondedAt: new Date(),
      },
    });

    // 10. A team cannot have two ACCEPTED LEADER membership rows
    await assert.rejects(() =>
      prisma.competitionTeamMember.create({
        data: {
          teamId: team1.id,
          competitionId: comp1Id,
          userId: user3Id,
          role: CompetitionTeamMemberRole.LEADER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
      }),
    );

    // 9. A user cannot have two ACCEPTED memberships in the same competition
    await assert.rejects(() =>
      prisma.competitionTeamMember.create({
        data: {
          teamId: team2.id,
          competitionId: comp1Id,
          userId: user2Id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
      }),
    );

    // 8. Historical DECLINED/LEFT/REMOVED membership rows coexist with a new INVITED row
    await prisma.competitionTeamMember.createMany({
      data: [
        {
          teamId: team1.id,
          competitionId: comp1Id,
          userId: user3Id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.DECLINED,
          respondedAt: new Date(),
        },
        {
          teamId: team1.id,
          competitionId: comp1Id,
          userId: user3Id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.LEFT,
          leftAt: new Date(),
        },
        {
          teamId: team1.id,
          competitionId: comp1Id,
          userId: user3Id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.REMOVED,
          removedAt: new Date(),
        },
      ],
    });

    const newInvite = await prisma.competitionTeamMember.create({
      data: {
        teamId: team1.id,
        competitionId: comp1Id,
        userId: user3Id,
        role: CompetitionTeamMemberRole.MEMBER,
        status: CompetitionTeamMemberStatus.INVITED,
        invitedById: user2Id,
      },
    });
    assert.equal(newInvite.status, CompetitionTeamMemberStatus.INVITED);

    // Duplicate active INVITED for same team & user rejected
    await assert.rejects(() =>
      prisma.competitionTeamMember.create({
        data: {
          teamId: team1.id,
          competitionId: comp1Id,
          userId: user3Id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.INVITED,
        },
      }),
    );

    // Team audit log creation
    const auditEntry = await prisma.competitionTeamAuditLog.create({
      data: {
        teamId: team1.id,
        actorUserId: user2Id,
        targetUserId: user3Id,
        action: CompetitionTeamAuditAction.MEMBER_INVITED,
        metadata: { source: 'schema-test' },
      },
    });
    assert.equal(auditEntry.action, CompetitionTeamAuditAction.MEMBER_INVITED);

    // 11. User deletion is restricted when historical team membership or registration records exist
    await assert.rejects(() => prisma.user.delete({ where: { id: user1Id } }));
    await assert.rejects(() => prisma.user.delete({ where: { id: user3Id } }));
  } finally {
    await prisma.competition.deleteMany({
      where: { id: { in: [comp1Id, comp2Id] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [adminId, user1Id, user2Id, user3Id] } },
    });
    await prisma.$disconnect();
  }
});
