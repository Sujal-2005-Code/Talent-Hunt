import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionTeamAuditAction,
  CompetitionTeamMemberRole,
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
  Prisma,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  CompetitionEligibilityService,
  type LockedCompetitionRow,
} from './competition-eligibility.service';
import type { CreateCompetitionTeamDto } from './dto/create-competition-team.dto';
import type { InviteTeamMemberDto } from './dto/invite-team-member.dto';
import type { TransferTeamLeadershipDto } from './dto/transfer-team-leadership.dto';
import type { WithdrawCompetitionDto } from './dto/withdraw-competition.dto';

interface LockedTeamRow {
  id: string;
  competitionId: string;
  name: string;
  normalizedName: string;
  leaderId: string;
  status: CompetitionTeamStatus;
  registeredAt: Date | null;
  withdrawnAt: Date | null;
}

export interface CompetitionTeamSummaryResponse {
  id: string;
  competitionId: string;
  name: string;
  leaderId: string;
  status: CompetitionTeamStatus;
  registeredAt: string | null;
  withdrawnAt: string | null;
  createdAt: string;
}

export interface CompetitionTeamMemberResponse {
  id: string;
  teamId: string;
  competitionId: string;
  userId: string;
  role: CompetitionTeamMemberRole;
  status: CompetitionTeamMemberStatus;
  invitedAt: string;
  respondedAt: string | null;
  leftAt: string | null;
  removedAt: string | null;
  user?: {
    id: string;
    username: string | null;
    displayName: string | null;
  };
}

export interface CompetitionTeamDetailResponse {
  team: CompetitionTeamSummaryResponse & {
    competition: {
      id: string;
      slug: string;
      title: string;
      minTeamSize: number;
      maxTeamSize: number;
    };
  };
  viewerAccess: 'MEMBER' | 'INVITED';
  acceptedMembers?: CompetitionTeamMemberResponse[];
  pendingInvites?: CompetitionTeamMemberResponse[];
  myInvitation?: CompetitionTeamMemberResponse;
}

export interface TeamRegistrationResponse {
  id: string;
  competitionId: string;
  teamId: string;
  registrationType: CompetitionRegistrationType;
  status: CompetitionRegistrationStatus;
  registeredAt: string;
  withdrawnAt: string | null;
  withdrawalReason: string | null;
}

@Injectable()
export class CompetitionsTeamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: CompetitionEligibilityService,
  ) {}

  async createTeam(
    authUser: SessionAuthenticatedUser,
    slug: string,
    dto: CreateCompetitionTeamDto,
    referenceDate: Date = new Date(),
  ): Promise<{ team: CompetitionTeamSummaryResponse }> {
    const normalizedName = this.normalizeTeamName(dto.name);

    try {
      const team = await this.prisma.$transaction(async (tx) => {
        const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
          tx,
          slug,
        );

        this.assertCompetitionAllowsTeam(competition);
        this.eligibilityService.assertWithinRegistrationWindow(competition, referenceDate);
        await this.eligibilityService.assertUserEligibleForCompetition(
          tx,
          authUser.id,
          competition.id,
        );

        await this.assertUserHasNoConflictingParticipation(tx, competition.id, authUser.id);

        const createdTeam = await tx.competitionTeam.create({
          data: {
            competitionId: competition.id,
            name: dto.name,
            normalizedName,
            leaderId: authUser.id,
            status: CompetitionTeamStatus.FORMING,
          },
          select: {
            id: true,
            competitionId: true,
            name: true,
            leaderId: true,
            status: true,
            registeredAt: true,
            withdrawnAt: true,
            createdAt: true,
          },
        });

        await tx.competitionTeamMember.create({
          data: {
            teamId: createdTeam.id,
            competitionId: competition.id,
            userId: authUser.id,
            role: CompetitionTeamMemberRole.LEADER,
            status: CompetitionTeamMemberStatus.ACCEPTED,
            invitedById: authUser.id,
            invitedAt: referenceDate,
            respondedAt: referenceDate,
          },
        });

        await tx.competitionTeamAuditLog.create({
          data: {
            teamId: createdTeam.id,
            actorUserId: authUser.id,
            targetUserId: authUser.id,
            action: CompetitionTeamAuditAction.TEAM_CREATED,
            metadata: {
              name: createdTeam.name,
              competitionId: competition.id,
            },
          },
        });

        return this.toTeamSummaryResponse(createdTeam);
      });

      return { team };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(
          'An active team with this name already exists in this competition.',
        );
      }
      throw error;
    }
  }

  async getTeamDetails(
    authUser: SessionAuthenticatedUser,
    slug: string,
    teamId: string,
  ): Promise<CompetitionTeamDetailResponse> {
    const normalizedSlug = slug.trim().toLowerCase();
    const competition = await this.prisma.competition.findFirst({
      where: {
        slug: normalizedSlug,
        status: CompetitionStatus.PUBLISHED,
      },
      select: {
        id: true,
        slug: true,
        title: true,
        minTeamSize: true,
        maxTeamSize: true,
      },
    });

    if (!competition) {
      throw new NotFoundException('Competition not found.');
    }

    const team = await this.prisma.competitionTeam.findFirst({
      where: {
        id: teamId,
        competitionId: competition.id,
      },
      select: {
        id: true,
        competitionId: true,
        name: true,
        leaderId: true,
        status: true,
        registeredAt: true,
        withdrawnAt: true,
        createdAt: true,
        members: {
          where: {
            status: {
              in: [CompetitionTeamMemberStatus.ACCEPTED, CompetitionTeamMemberStatus.INVITED],
            },
          },
          orderBy: [{ invitedAt: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            teamId: true,
            competitionId: true,
            userId: true,
            role: true,
            status: true,
            invitedAt: true,
            respondedAt: true,
            leftAt: true,
            removedAt: true,
            user: {
              select: {
                id: true,
                userProfile: {
                  select: {
                    username: true,
                    displayName: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!team) {
      throw new NotFoundException('Competition team not found.');
    }

    const viewerAccepted = team.members.find(
      (member) =>
        member.userId === authUser.id && member.status === CompetitionTeamMemberStatus.ACCEPTED,
    );

    const viewerInvited = team.members.find(
      (member) =>
        member.userId === authUser.id && member.status === CompetitionTeamMemberStatus.INVITED,
    );

    if (!viewerAccepted && !viewerInvited) {
      throw new ForbiddenException('You do not have permission to view this competition team.');
    }

    const baseTeam = {
      ...this.toTeamSummaryResponse(team),
      competition,
    };

    if (viewerAccepted) {
      const acceptedMembers = team.members
        .filter((member) => member.status === CompetitionTeamMemberStatus.ACCEPTED)
        .map((member) => this.toMemberResponse(member, true));
      const pendingInvites = team.members
        .filter((member) => member.status === CompetitionTeamMemberStatus.INVITED)
        .map((member) => this.toMemberResponse(member, true));

      return {
        team: baseTeam,
        viewerAccess: 'MEMBER',
        acceptedMembers,
        pendingInvites,
      };
    }

    return {
      team: baseTeam,
      viewerAccess: 'INVITED',
      myInvitation: this.toMemberResponse(viewerInvited!, false),
    };
  }

  async inviteMember(
    authUser: SessionAuthenticatedUser,
    slug: string,
    teamId: string,
    dto: InviteTeamMemberDto,
    referenceDate: Date = new Date(),
  ): Promise<{ member: CompetitionTeamMemberResponse }> {
    try {
      const member = await this.prisma.$transaction(async (tx) => {
        const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
          tx,
          slug,
        );
        this.assertCompetitionAllowsTeam(competition);
        this.eligibilityService.assertWithinRegistrationWindow(competition, referenceDate);

        const team = await this.lockTeamForUpdate(tx, competition.id, teamId);

        if (team.leaderId !== authUser.id) {
          throw new ForbiddenException('Only the team leader can invite members.');
        }

        if (team.status !== CompetitionTeamStatus.FORMING) {
          throw new ConflictException('Invitations can only be sent while the team is FORMING.');
        }

        const targetProfile = await tx.userProfile.findUnique({
          where: { username: dto.username },
          select: { userId: true },
        });

        if (!targetProfile) {
          throw new NotFoundException('Target user not found.');
        }

        const targetUserId = targetProfile.userId;
        if (targetUserId === authUser.id) {
          throw new BadRequestException('You cannot invite yourself to your own team.');
        }

        await this.eligibilityService.assertUserEligibleForCompetition(
          tx,
          targetUserId,
          competition.id,
        );

        await this.assertUserHasNoConflictingParticipation(tx, competition.id, targetUserId);

        const existingTeamMembership = await tx.competitionTeamMember.findFirst({
          where: {
            teamId: team.id,
            userId: targetUserId,
            status: {
              in: [CompetitionTeamMemberStatus.INVITED, CompetitionTeamMemberStatus.ACCEPTED],
            },
          },
          select: { status: true },
        });

        if (existingTeamMembership) {
          throw new ConflictException(
            existingTeamMembership.status === CompetitionTeamMemberStatus.ACCEPTED
              ? 'This user is already an accepted member of the team.'
              : 'An active invitation already exists for this user on this team.',
          );
        }

        const rosterReservedCount = await tx.competitionTeamMember.count({
          where: {
            teamId: team.id,
            status: {
              in: [CompetitionTeamMemberStatus.ACCEPTED, CompetitionTeamMemberStatus.INVITED],
            },
          },
        });

        if (rosterReservedCount >= competition.maxTeamSize) {
          throw new ConflictException(
            'Team has already reached the maximum roster size for this competition.',
          );
        }

        const created = await tx.competitionTeamMember.create({
          data: {
            teamId: team.id,
            competitionId: competition.id,
            userId: targetUserId,
            role: CompetitionTeamMemberRole.MEMBER,
            status: CompetitionTeamMemberStatus.INVITED,
            invitedById: authUser.id,
            invitedAt: referenceDate,
          },
          select: {
            id: true,
            teamId: true,
            competitionId: true,
            userId: true,
            role: true,
            status: true,
            invitedAt: true,
            respondedAt: true,
            leftAt: true,
            removedAt: true,
          },
        });

        await tx.competitionTeamAuditLog.create({
          data: {
            teamId: team.id,
            actorUserId: authUser.id,
            targetUserId,
            action: CompetitionTeamAuditAction.MEMBER_INVITED,
            metadata: {
              username: dto.username,
            },
          },
        });

        return this.toMemberResponse(created, false);
      });

      return { member };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An active invitation or membership already exists.');
      }
      throw error;
    }
  }

  async acceptInvite(
    authUser: SessionAuthenticatedUser,
    slug: string,
    teamId: string,
    referenceDate: Date = new Date(),
  ): Promise<{ member: CompetitionTeamMemberResponse; declinedCompetingInviteCount: number }> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
          tx,
          slug,
        );
        this.assertCompetitionAllowsTeam(competition);
        this.eligibilityService.assertWithinRegistrationWindow(competition, referenceDate);

        const team = await this.lockTeamForUpdate(tx, competition.id, teamId);

        if (team.status !== CompetitionTeamStatus.FORMING) {
          throw new ConflictException(
            'Invitations can only be accepted while the team is FORMING.',
          );
        }

        const pendingInvite = await tx.competitionTeamMember.findFirst({
          where: {
            teamId: team.id,
            competitionId: competition.id,
            userId: authUser.id,
            status: CompetitionTeamMemberStatus.INVITED,
          },
          select: { id: true },
        });

        if (!pendingInvite) {
          throw new NotFoundException('Pending team invitation not found.');
        }

        await this.eligibilityService.assertUserEligibleForCompetition(
          tx,
          authUser.id,
          competition.id,
        );

        await this.assertUserHasNoConflictingParticipation(tx, competition.id, authUser.id);

        const acceptedCount = await tx.competitionTeamMember.count({
          where: {
            teamId: team.id,
            status: CompetitionTeamMemberStatus.ACCEPTED,
          },
        });

        if (acceptedCount >= competition.maxTeamSize) {
          throw new ConflictException(
            'Team has already reached the maximum roster size for this competition.',
          );
        }

        const updatedCount = await tx.competitionTeamMember.updateMany({
          where: {
            id: pendingInvite.id,
            userId: authUser.id,
            status: CompetitionTeamMemberStatus.INVITED,
          },
          data: {
            status: CompetitionTeamMemberStatus.ACCEPTED,
            respondedAt: referenceDate,
          },
        });

        if (updatedCount.count !== 1) {
          throw new ConflictException('Invitation was already responded to concurrently.');
        }

        const competingInvites = await tx.competitionTeamMember.findMany({
          where: {
            competitionId: competition.id,
            userId: authUser.id,
            status: CompetitionTeamMemberStatus.INVITED,
            id: { not: pendingInvite.id },
          },
          select: {
            id: true,
            teamId: true,
          },
        });

        if (competingInvites.length > 0) {
          await tx.competitionTeamMember.updateMany({
            where: {
              id: { in: competingInvites.map((inv) => inv.id) },
              status: CompetitionTeamMemberStatus.INVITED,
            },
            data: {
              status: CompetitionTeamMemberStatus.DECLINED,
              respondedAt: referenceDate,
            },
          });

          await tx.competitionTeamAuditLog.createMany({
            data: competingInvites.map((inv) => ({
              teamId: inv.teamId,
              actorUserId: authUser.id,
              targetUserId: authUser.id,
              action: CompetitionTeamAuditAction.INVITE_DECLINED,
              metadata: {
                reason: 'AUTO_DECLINED_ON_COMPETING_ACCEPT',
                acceptedTeamId: team.id,
              },
            })),
          });
        }

        await tx.competitionTeamAuditLog.create({
          data: {
            teamId: team.id,
            actorUserId: authUser.id,
            targetUserId: authUser.id,
            action: CompetitionTeamAuditAction.INVITE_ACCEPTED,
            metadata: {
              declinedCompetingInviteCount: competingInvites.length,
            },
          },
        });

        const updatedMember = await tx.competitionTeamMember.findUniqueOrThrow({
          where: { id: pendingInvite.id },
          select: {
            id: true,
            teamId: true,
            competitionId: true,
            userId: true,
            role: true,
            status: true,
            invitedAt: true,
            respondedAt: true,
            leftAt: true,
            removedAt: true,
          },
        });

        return {
          member: this.toMemberResponse(updatedMember, false),
          declinedCompetingInviteCount: competingInvites.length,
        };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(
          'You already have an active team membership in this competition.',
        );
      }
      throw error;
    }
  }

  async declineInvite(
    authUser: SessionAuthenticatedUser,
    slug: string,
    teamId: string,
    referenceDate: Date = new Date(),
  ): Promise<{ member: CompetitionTeamMemberResponse }> {
    const member = await this.prisma.$transaction(async (tx) => {
      const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
        tx,
        slug,
      );
      this.assertCompetitionAllowsTeam(competition);

      const team = await this.lockTeamForUpdate(tx, competition.id, teamId);

      const pendingInvite = await tx.competitionTeamMember.findFirst({
        where: {
          teamId: team.id,
          competitionId: competition.id,
          userId: authUser.id,
          status: CompetitionTeamMemberStatus.INVITED,
        },
        select: { id: true },
      });

      if (!pendingInvite) {
        throw new NotFoundException('Pending team invitation not found.');
      }

      const updatedCount = await tx.competitionTeamMember.updateMany({
        where: {
          id: pendingInvite.id,
          userId: authUser.id,
          status: CompetitionTeamMemberStatus.INVITED,
        },
        data: {
          status: CompetitionTeamMemberStatus.DECLINED,
          respondedAt: referenceDate,
        },
      });

      if (updatedCount.count !== 1) {
        throw new ConflictException('Invitation was already responded to concurrently.');
      }

      await tx.competitionTeamAuditLog.create({
        data: {
          teamId: team.id,
          actorUserId: authUser.id,
          targetUserId: authUser.id,
          action: CompetitionTeamAuditAction.INVITE_DECLINED,
          metadata: {
            reason: 'DECLINED_BY_INVITEE',
          },
        },
      });

      const updatedMember = await tx.competitionTeamMember.findUniqueOrThrow({
        where: { id: pendingInvite.id },
        select: {
          id: true,
          teamId: true,
          competitionId: true,
          userId: true,
          role: true,
          status: true,
          invitedAt: true,
          respondedAt: true,
          leftAt: true,
          removedAt: true,
        },
      });

      return this.toMemberResponse(updatedMember, false);
    });

    return { member };
  }

  async revokeInvite(
    authUser: SessionAuthenticatedUser,
    slug: string,
    teamId: string,
    rawMemberId: string,
    referenceDate: Date = new Date(),
  ): Promise<{ member: CompetitionTeamMemberResponse }> {
    const memberId = rawMemberId.trim();
    if (!memberId) {
      throw new BadRequestException('Invalid pending invitation identifier.');
    }

    const member = await this.prisma.$transaction(async (tx) => {
      const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
        tx,
        slug,
      );
      this.assertCompetitionAllowsTeam(competition);

      if (referenceDate.getTime() >= competition.registrationEnd.getTime()) {
        throw new ConflictException(
          'Competition registration window has closed; pending invitations can no longer be revoked.',
        );
      }

      const team = await this.lockTeamForUpdate(tx, competition.id, teamId);

      if (team.leaderId !== authUser.id) {
        throw new ForbiddenException('Only the team leader can revoke pending invitations.');
      }

      if (team.status !== CompetitionTeamStatus.FORMING) {
        throw new ConflictException(
          'Pending invitations can only be revoked while the team is FORMING.',
        );
      }

      const target = await tx.competitionTeamMember.findFirst({
        where: {
          id: memberId,
          teamId: team.id,
          competitionId: competition.id,
        },
        select: {
          id: true,
          userId: true,
          status: true,
        },
      });

      if (!target) {
        throw new NotFoundException('Pending team invitation not found.');
      }

      if (target.status !== CompetitionTeamMemberStatus.INVITED) {
        throw new ConflictException('Only pending INVITED memberships can be revoked.');
      }

      const updatedCount = await tx.competitionTeamMember.updateMany({
        where: {
          id: target.id,
          teamId: team.id,
          competitionId: competition.id,
          status: CompetitionTeamMemberStatus.INVITED,
        },
        data: {
          status: CompetitionTeamMemberStatus.REMOVED,
          removedAt: referenceDate,
        },
      });

      if (updatedCount.count !== 1) {
        throw new ConflictException('Invitation was already responded to concurrently.');
      }

      await tx.competitionTeamAuditLog.create({
        data: {
          teamId: team.id,
          actorUserId: authUser.id,
          targetUserId: target.userId,
          action: CompetitionTeamAuditAction.MEMBER_REMOVED,
          metadata: {
            reason: 'INVITE_REVOKED',
            memberId: target.id,
          },
        },
      });

      const updatedMember = await tx.competitionTeamMember.findUniqueOrThrow({
        where: { id: target.id },
        select: {
          id: true,
          teamId: true,
          competitionId: true,
          userId: true,
          role: true,
          status: true,
          invitedAt: true,
          respondedAt: true,
          leftAt: true,
          removedAt: true,
        },
      });

      return this.toMemberResponse(updatedMember, false);
    });

    return { member };
  }

  async registerTeam(
    authUser: SessionAuthenticatedUser,
    slug: string,
    teamId: string,
    referenceDate: Date = new Date(),
  ): Promise<{ team: CompetitionTeamSummaryResponse; registration: TeamRegistrationResponse }> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
          tx,
          slug,
        );
        this.assertCompetitionAllowsTeam(competition);
        this.eligibilityService.assertWithinRegistrationWindow(competition, referenceDate);

        const team = await this.lockTeamForUpdate(tx, competition.id, teamId);

        if (team.leaderId !== authUser.id) {
          throw new ForbiddenException('Only the team leader can register the team.');
        }

        if (team.status !== CompetitionTeamStatus.FORMING) {
          throw new ConflictException('Only FORMING teams can be registered.');
        }

        const priorTeamRegistrations = await tx.competitionRegistration.findMany({
          where: {
            competitionId: competition.id,
            teamId: team.id,
            status: {
              in: [
                CompetitionRegistrationStatus.REGISTERED,
                CompetitionRegistrationStatus.DISQUALIFIED,
              ],
            },
          },
          select: { status: true },
        });

        if (
          priorTeamRegistrations.some(
            (reg) => reg.status === CompetitionRegistrationStatus.DISQUALIFIED,
          )
        ) {
          throw new ForbiddenException(
            'This team has been disqualified from the competition and cannot register again.',
          );
        }

        if (
          priorTeamRegistrations.some(
            (reg) => reg.status === CompetitionRegistrationStatus.REGISTERED,
          )
        ) {
          throw new ConflictException('This team is already registered for this competition.');
        }

        const acceptedMembers = await tx.competitionTeamMember.findMany({
          where: {
            teamId: team.id,
            status: CompetitionTeamMemberStatus.ACCEPTED,
          },
          select: {
            id: true,
            userId: true,
            role: true,
          },
        });

        if (acceptedMembers.length < competition.minTeamSize) {
          throw new BadRequestException(
            `Team requires at least ${competition.minTeamSize} accepted members to register.`,
          );
        }

        if (acceptedMembers.length > competition.maxTeamSize) {
          throw new BadRequestException(
            `Team exceeds the maximum size of ${competition.maxTeamSize} accepted members.`,
          );
        }

        const acceptedLeader = acceptedMembers.find(
          (member) =>
            member.userId === team.leaderId && member.role === CompetitionTeamMemberRole.LEADER,
        );
        if (!acceptedLeader) {
          throw new ConflictException('Team leader membership state is inconsistent.');
        }

        for (const member of acceptedMembers) {
          await this.eligibilityService.assertUserEligibleForCompetition(
            tx,
            member.userId,
            competition.id,
          );

          await this.eligibilityService.assertUserHasNoDisqualifiedParticipation(
            tx,
            competition.id,
            member.userId,
          );

          const memberIndividualReg = await tx.competitionRegistration.findFirst({
            where: {
              competitionId: competition.id,
              userId: member.userId,
              registrationType: CompetitionRegistrationType.INDIVIDUAL,
              status: CompetitionRegistrationStatus.REGISTERED,
            },
            select: { id: true },
          });

          if (memberIndividualReg) {
            throw new ConflictException(
              'A team member already has an active individual registration in this competition.',
            );
          }
        }

        await this.eligibilityService.assertCompetitionHasCapacity(tx, competition);

        const createdRegistration = await tx.competitionRegistration.create({
          data: {
            competitionId: competition.id,
            teamId: team.id,
            userId: null,
            registrationType: CompetitionRegistrationType.TEAM,
            status: CompetitionRegistrationStatus.REGISTERED,
            registeredAt: referenceDate,
          },
          select: {
            id: true,
            competitionId: true,
            teamId: true,
            registrationType: true,
            status: true,
            registeredAt: true,
            withdrawnAt: true,
            withdrawalReason: true,
          },
        });

        const teamTransition = await tx.competitionTeam.updateMany({
          where: {
            id: team.id,
            status: CompetitionTeamStatus.FORMING,
          },
          data: {
            status: CompetitionTeamStatus.REGISTERED,
            registeredAt: referenceDate,
          },
        });

        if (teamTransition.count !== 1) {
          throw new ConflictException('Team state changed concurrently.');
        }

        await tx.competitionTeamAuditLog.create({
          data: {
            teamId: team.id,
            actorUserId: authUser.id,
            action: CompetitionTeamAuditAction.TEAM_REGISTERED,
            metadata: {
              registrationId: createdRegistration.id,
              memberCount: acceptedMembers.length,
            },
          },
        });

        const updatedTeam = await tx.competitionTeam.findUniqueOrThrow({
          where: { id: team.id },
          select: {
            id: true,
            competitionId: true,
            name: true,
            leaderId: true,
            status: true,
            registeredAt: true,
            withdrawnAt: true,
            createdAt: true,
          },
        });

        return {
          team: this.toTeamSummaryResponse(updatedTeam),
          registration: {
            id: createdRegistration.id,
            competitionId: createdRegistration.competitionId,
            teamId: createdRegistration.teamId!,
            registrationType: createdRegistration.registrationType,
            status: createdRegistration.status,
            registeredAt: createdRegistration.registeredAt.toISOString(),
            withdrawnAt: createdRegistration.withdrawnAt
              ? createdRegistration.withdrawnAt.toISOString()
              : null,
            withdrawalReason: createdRegistration.withdrawalReason,
          },
        };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This team is already registered for this competition.');
      }
      throw error;
    }
  }

  async withdrawTeam(
    authUser: SessionAuthenticatedUser,
    slug: string,
    teamId: string,
    dto: WithdrawCompetitionDto,
    referenceDate: Date = new Date(),
  ): Promise<{ team: CompetitionTeamSummaryResponse; registration: TeamRegistrationResponse }> {
    return this.prisma.$transaction(async (tx) => {
      const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
        tx,
        slug,
      );

      if (referenceDate.getTime() >= competition.registrationEnd.getTime()) {
        throw new ConflictException(
          'Competition registration window has closed; team withdrawal is no longer permitted.',
        );
      }

      const team = await this.lockTeamForUpdate(tx, competition.id, teamId);

      if (team.leaderId !== authUser.id) {
        throw new ForbiddenException('Only the team leader can withdraw the team.');
      }

      if (team.status !== CompetitionTeamStatus.REGISTERED) {
        throw new ConflictException('Only REGISTERED teams can be withdrawn.');
      }

      const activeRegistration = await tx.competitionRegistration.findFirst({
        where: {
          competitionId: competition.id,
          teamId: team.id,
          registrationType: CompetitionRegistrationType.TEAM,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        select: { id: true },
      });

      if (!activeRegistration) {
        throw new NotFoundException('Active team registration not found.');
      }

      const regTransition = await tx.competitionRegistration.updateMany({
        where: {
          id: activeRegistration.id,
          teamId: team.id,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        data: {
          status: CompetitionRegistrationStatus.WITHDRAWN,
          withdrawnAt: referenceDate,
          withdrawalReason: dto.reason ?? null,
        },
      });

      if (regTransition.count !== 1) {
        throw new ConflictException('Team registration was already withdrawn concurrently.');
      }

      const teamTransition = await tx.competitionTeam.updateMany({
        where: {
          id: team.id,
          status: CompetitionTeamStatus.REGISTERED,
        },
        data: {
          status: CompetitionTeamStatus.WITHDRAWN,
          withdrawnAt: referenceDate,
        },
      });

      if (teamTransition.count !== 1) {
        throw new ConflictException('Team status changed concurrently.');
      }

      const pendingInvites = await tx.competitionTeamMember.findMany({
        where: {
          teamId: team.id,
          status: CompetitionTeamMemberStatus.INVITED,
        },
        select: {
          id: true,
          userId: true,
        },
      });

      if (pendingInvites.length > 0) {
        await tx.competitionTeamMember.updateMany({
          where: {
            id: { in: pendingInvites.map((inv) => inv.id) },
            status: CompetitionTeamMemberStatus.INVITED,
          },
          data: {
            status: CompetitionTeamMemberStatus.DECLINED,
            respondedAt: referenceDate,
          },
        });

        await tx.competitionTeamAuditLog.createMany({
          data: pendingInvites.map((inv) => ({
            teamId: team.id,
            actorUserId: authUser.id,
            targetUserId: inv.userId,
            action: CompetitionTeamAuditAction.INVITE_DECLINED,
            metadata: {
              reason: 'TEAM_WITHDRAWN',
            },
          })),
        });
      }

      await tx.competitionTeamAuditLog.create({
        data: {
          teamId: team.id,
          actorUserId: authUser.id,
          action: CompetitionTeamAuditAction.TEAM_WITHDRAWN,
          metadata: {
            registrationId: activeRegistration.id,
            reason: dto.reason ?? null,
            declinedPendingInviteCount: pendingInvites.length,
          },
        },
      });

      const [updatedTeam, updatedRegistration] = await Promise.all([
        tx.competitionTeam.findUniqueOrThrow({
          where: { id: team.id },
          select: {
            id: true,
            competitionId: true,
            name: true,
            leaderId: true,
            status: true,
            registeredAt: true,
            withdrawnAt: true,
            createdAt: true,
          },
        }),
        tx.competitionRegistration.findUniqueOrThrow({
          where: { id: activeRegistration.id },
          select: {
            id: true,
            competitionId: true,
            teamId: true,
            registrationType: true,
            status: true,
            registeredAt: true,
            withdrawnAt: true,
            withdrawalReason: true,
          },
        }),
      ]);

      return {
        team: this.toTeamSummaryResponse(updatedTeam),
        registration: {
          id: updatedRegistration.id,
          competitionId: updatedRegistration.competitionId,
          teamId: updatedRegistration.teamId!,
          registrationType: updatedRegistration.registrationType,
          status: updatedRegistration.status,
          registeredAt: updatedRegistration.registeredAt.toISOString(),
          withdrawnAt: updatedRegistration.withdrawnAt
            ? updatedRegistration.withdrawnAt.toISOString()
            : null,
          withdrawalReason: updatedRegistration.withdrawalReason,
        },
      };
    });
  }

  async leaveTeam(
    authUser: SessionAuthenticatedUser,
    slug: string,
    teamId: string,
    referenceDate: Date = new Date(),
  ): Promise<{ member: CompetitionTeamMemberResponse }> {
    const member = await this.prisma.$transaction(async (tx) => {
      const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
        tx,
        slug,
      );

      if (referenceDate.getTime() >= competition.registrationEnd.getTime()) {
        throw new ConflictException('Team rosters are frozen after the registration deadline.');
      }

      const team = await this.lockTeamForUpdate(tx, competition.id, teamId);

      if (
        team.status !== CompetitionTeamStatus.FORMING &&
        team.status !== CompetitionTeamStatus.WITHDRAWN
      ) {
        throw new ConflictException('Cannot leave a team after it has been registered or closed.');
      }

      if (team.leaderId === authUser.id) {
        throw new ForbiddenException(
          'The team leader must transfer leadership before leaving the team.',
        );
      }

      const membership = await tx.competitionTeamMember.findFirst({
        where: {
          teamId: team.id,
          userId: authUser.id,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        select: {
          id: true,
          role: true,
        },
      });

      if (!membership) {
        throw new NotFoundException('Active team membership not found.');
      }

      if (membership.role === CompetitionTeamMemberRole.LEADER) {
        throw new ForbiddenException(
          'The team leader must transfer leadership before leaving the team.',
        );
      }

      const updatedCount = await tx.competitionTeamMember.updateMany({
        where: {
          id: membership.id,
          userId: authUser.id,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        data: {
          status: CompetitionTeamMemberStatus.LEFT,
          leftAt: referenceDate,
        },
      });

      if (updatedCount.count !== 1) {
        throw new ConflictException('Membership state changed concurrently.');
      }

      await tx.competitionTeamAuditLog.create({
        data: {
          teamId: team.id,
          actorUserId: authUser.id,
          targetUserId: authUser.id,
          action: CompetitionTeamAuditAction.MEMBER_LEFT,
        },
      });

      const updated = await tx.competitionTeamMember.findUniqueOrThrow({
        where: { id: membership.id },
        select: {
          id: true,
          teamId: true,
          competitionId: true,
          userId: true,
          role: true,
          status: true,
          invitedAt: true,
          respondedAt: true,
          leftAt: true,
          removedAt: true,
        },
      });

      return this.toMemberResponse(updated, false);
    });

    return { member };
  }

  async removeMember(
    authUser: SessionAuthenticatedUser,
    slug: string,
    teamId: string,
    targetUserId: string,
    referenceDate: Date = new Date(),
  ): Promise<{ member: CompetitionTeamMemberResponse }> {
    const member = await this.prisma.$transaction(async (tx) => {
      const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
        tx,
        slug,
      );

      if (referenceDate.getTime() >= competition.registrationEnd.getTime()) {
        throw new ConflictException('Team rosters are frozen after the registration deadline.');
      }

      const team = await this.lockTeamForUpdate(tx, competition.id, teamId);

      if (team.leaderId !== authUser.id) {
        throw new ForbiddenException('Only the team leader can remove members.');
      }

      if (
        team.status !== CompetitionTeamStatus.FORMING &&
        team.status !== CompetitionTeamStatus.WITHDRAWN
      ) {
        throw new ConflictException(
          'Cannot remove members after the team has been registered or closed.',
        );
      }

      if (targetUserId === authUser.id) {
        throw new BadRequestException('Team leader cannot remove themselves.');
      }

      const membership = await tx.competitionTeamMember.findFirst({
        where: {
          teamId: team.id,
          userId: targetUserId,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        select: {
          id: true,
          role: true,
        },
      });

      if (!membership) {
        throw new NotFoundException('Accepted team member not found.');
      }

      if (membership.role === CompetitionTeamMemberRole.LEADER) {
        throw new BadRequestException('Team leader cannot be removed.');
      }

      const updatedCount = await tx.competitionTeamMember.updateMany({
        where: {
          id: membership.id,
          userId: targetUserId,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        data: {
          status: CompetitionTeamMemberStatus.REMOVED,
          removedAt: referenceDate,
        },
      });

      if (updatedCount.count !== 1) {
        throw new ConflictException('Membership state changed concurrently.');
      }

      await tx.competitionTeamAuditLog.create({
        data: {
          teamId: team.id,
          actorUserId: authUser.id,
          targetUserId,
          action: CompetitionTeamAuditAction.MEMBER_REMOVED,
        },
      });

      const updated = await tx.competitionTeamMember.findUniqueOrThrow({
        where: { id: membership.id },
        select: {
          id: true,
          teamId: true,
          competitionId: true,
          userId: true,
          role: true,
          status: true,
          invitedAt: true,
          respondedAt: true,
          leftAt: true,
          removedAt: true,
        },
      });

      return this.toMemberResponse(updated, false);
    });

    return { member };
  }

  async transferLeadership(
    authUser: SessionAuthenticatedUser,
    slug: string,
    teamId: string,
    dto: TransferTeamLeadershipDto,
    referenceDate: Date = new Date(),
  ): Promise<{ team: CompetitionTeamSummaryResponse }> {
    const team = await this.prisma.$transaction(async (tx) => {
      const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
        tx,
        slug,
      );

      if (referenceDate.getTime() >= competition.registrationEnd.getTime()) {
        throw new ConflictException('Team rosters are frozen after the registration deadline.');
      }

      const lockedTeam = await this.lockTeamForUpdate(tx, competition.id, teamId);

      if (
        lockedTeam.status !== CompetitionTeamStatus.FORMING &&
        lockedTeam.status !== CompetitionTeamStatus.WITHDRAWN
      ) {
        throw new ConflictException(
          'Leadership transfer is only permitted for FORMING or WITHDRAWN teams.',
        );
      }

      if (lockedTeam.leaderId !== authUser.id) {
        throw new ForbiddenException('Only the current team leader can transfer leadership.');
      }

      if (dto.targetUserId === authUser.id) {
        throw new BadRequestException('Cannot transfer leadership to yourself.');
      }

      const [currentLeaderMember, targetMember] = await Promise.all([
        tx.competitionTeamMember.findFirst({
          where: {
            teamId: lockedTeam.id,
            userId: authUser.id,
            role: CompetitionTeamMemberRole.LEADER,
            status: CompetitionTeamMemberStatus.ACCEPTED,
          },
          select: { id: true },
        }),
        tx.competitionTeamMember.findFirst({
          where: {
            teamId: lockedTeam.id,
            userId: dto.targetUserId,
            role: CompetitionTeamMemberRole.MEMBER,
            status: CompetitionTeamMemberStatus.ACCEPTED,
          },
          select: { id: true },
        }),
      ]);

      if (!currentLeaderMember) {
        throw new ConflictException('Current team leader membership state is inconsistent.');
      }

      if (!targetMember) {
        throw new BadRequestException(
          'Target user must be an accepted member of this team to receive leadership.',
        );
      }

      // Demote old leader BEFORE promoting new leader to satisfy competition_team_members_single_leader_uidx.
      const demoted = await tx.competitionTeamMember.updateMany({
        where: {
          id: currentLeaderMember.id,
          role: CompetitionTeamMemberRole.LEADER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        data: {
          role: CompetitionTeamMemberRole.MEMBER,
        },
      });

      if (demoted.count !== 1) {
        throw new ConflictException('Leadership state changed concurrently.');
      }

      const promoted = await tx.competitionTeamMember.updateMany({
        where: {
          id: targetMember.id,
          role: CompetitionTeamMemberRole.MEMBER,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        data: {
          role: CompetitionTeamMemberRole.LEADER,
        },
      });

      if (promoted.count !== 1) {
        throw new ConflictException('Target member state changed concurrently.');
      }

      await tx.competitionTeam.update({
        where: { id: lockedTeam.id },
        data: {
          leaderId: dto.targetUserId,
        },
      });

      await tx.competitionTeamAuditLog.create({
        data: {
          teamId: lockedTeam.id,
          actorUserId: authUser.id,
          targetUserId: dto.targetUserId,
          action: CompetitionTeamAuditAction.LEADERSHIP_TRANSFERRED,
          metadata: {
            previousLeaderId: authUser.id,
            newLeaderId: dto.targetUserId,
          },
        },
      });

      const updatedTeam = await tx.competitionTeam.findUniqueOrThrow({
        where: { id: lockedTeam.id },
        select: {
          id: true,
          competitionId: true,
          name: true,
          leaderId: true,
          status: true,
          registeredAt: true,
          withdrawnAt: true,
          createdAt: true,
        },
      });

      return this.toTeamSummaryResponse(updatedTeam);
    });

    return { team };
  }

  private normalizeTeamName(name: string): string {
    return name.trim().toLowerCase().replace(/\s+/g, ' ');
  }

  private assertCompetitionAllowsTeam(
    competition: Pick<LockedCompetitionRow, 'participationMode'>,
  ): void {
    if (
      competition.participationMode !== CompetitionParticipationMode.TEAM &&
      competition.participationMode !== CompetitionParticipationMode.BOTH
    ) {
      throw new BadRequestException('This competition does not support team participation.');
    }
  }

  private async lockTeamForUpdate(
    tx: Prisma.TransactionClient,
    competitionId: string,
    teamId: string,
  ): Promise<LockedTeamRow> {
    const rows = await tx.$queryRaw<LockedTeamRow[]>`
      SELECT
        id,
        competition_id AS "competitionId",
        name,
        normalized_name AS "normalizedName",
        leader_id AS "leaderId",
        status,
        registered_at AS "registeredAt",
        withdrawn_at AS "withdrawnAt"
      FROM competition_teams
      WHERE id = ${teamId} AND competition_id = ${competitionId}
      FOR UPDATE
    `;

    const team = rows[0];
    if (!team) {
      throw new NotFoundException('Competition team not found.');
    }

    return team;
  }

  private async assertUserHasNoConflictingParticipation(
    tx: Prisma.TransactionClient,
    competitionId: string,
    userId: string,
  ): Promise<void> {
    await this.eligibilityService.assertUserHasNoDisqualifiedParticipation(
      tx,
      competitionId,
      userId,
    );

    const individualReg = await tx.competitionRegistration.findFirst({
      where: {
        competitionId,
        userId,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
      select: { id: true },
    });

    if (individualReg) {
      throw new ConflictException(
        'User already has an active individual registration in this competition.',
      );
    }

    const acceptedTeamMembership = await tx.competitionTeamMember.findFirst({
      where: {
        competitionId,
        userId,
        status: CompetitionTeamMemberStatus.ACCEPTED,
      },
      select: { id: true },
    });

    if (acceptedTeamMembership) {
      throw new ConflictException(
        'User is already an accepted member of another team in this competition.',
      );
    }
  }

  private toTeamSummaryResponse(record: {
    id: string;
    competitionId: string;
    name: string;
    leaderId: string;
    status: CompetitionTeamStatus;
    registeredAt: Date | null;
    withdrawnAt: Date | null;
    createdAt: Date;
  }): CompetitionTeamSummaryResponse {
    return {
      id: record.id,
      competitionId: record.competitionId,
      name: record.name,
      leaderId: record.leaderId,
      status: record.status,
      registeredAt: record.registeredAt ? record.registeredAt.toISOString() : null,
      withdrawnAt: record.withdrawnAt ? record.withdrawnAt.toISOString() : null,
      createdAt: record.createdAt.toISOString(),
    };
  }

  private toMemberResponse(
    record: {
      id: string;
      teamId: string;
      competitionId: string;
      userId: string;
      role: CompetitionTeamMemberRole;
      status: CompetitionTeamMemberStatus;
      invitedAt: Date;
      respondedAt: Date | null;
      leftAt: Date | null;
      removedAt: Date | null;
      user?: {
        id: string;
        userProfile: {
          username: string | null;
          displayName: string | null;
        } | null;
      };
    },
    includeUserProfile: boolean,
  ): CompetitionTeamMemberResponse {
    const response: CompetitionTeamMemberResponse = {
      id: record.id,
      teamId: record.teamId,
      competitionId: record.competitionId,
      userId: record.userId,
      role: record.role,
      status: record.status,
      invitedAt: record.invitedAt.toISOString(),
      respondedAt: record.respondedAt ? record.respondedAt.toISOString() : null,
      leftAt: record.leftAt ? record.leftAt.toISOString() : null,
      removedAt: record.removedAt ? record.removedAt.toISOString() : null,
    };

    if (includeUserProfile && record.user) {
      response.user = {
        id: record.user.id,
        username: record.user.userProfile?.username ?? null,
        displayName: record.user.userProfile?.displayName ?? null,
      };
    }

    return response;
  }
}
