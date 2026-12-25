import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionTeamMemberRole,
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
  Prisma,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import { calculateCompetitionPhase, type CompetitionPhase } from './competition-phase.utils';
import { CompetitionEligibilityService } from './competition-eligibility.service';
import type { WithdrawCompetitionDto } from './dto/withdraw-competition.dto';

export interface IndividualRegistrationResponse {
  id: string;
  competitionId: string;
  registrationType: CompetitionRegistrationType;
  status: CompetitionRegistrationStatus;
  registeredAt: string;
  withdrawnAt: string | null;
  withdrawalReason: string | null;
  competition: {
    id: string;
    slug: string;
    title: string;
  };
}

export interface MyRegistrationsResponse {
  individualRegistrations: Array<{
    id: string;
    registrationType: CompetitionRegistrationType;
    status: CompetitionRegistrationStatus;
    registeredAt: string;
    withdrawnAt: string | null;
    withdrawalReason: string | null;
    competition: {
      id: string;
      slug: string;
      title: string;
      participationMode: CompetitionParticipationMode;
      status: CompetitionStatus;
      phase: CompetitionPhase | null;
      registrationStart: string;
      registrationEnd: string;
      competitionStart: string;
      competitionEnd: string;
    };
  }>;
  teamMemberships: Array<{
    id: string;
    role: CompetitionTeamMemberRole;
    status: CompetitionTeamMemberStatus;
    respondedAt: string | null;
    team: {
      id: string;
      name: string;
      status: CompetitionTeamStatus;
      competition: {
        id: string;
        slug: string;
        title: string;
      };
    };
  }>;
  incomingTeamInvitations: Array<{
    id: string;
    role: CompetitionTeamMemberRole;
    status: CompetitionTeamMemberStatus;
    invitedAt: string;
    team: {
      id: string;
      name: string;
      status: CompetitionTeamStatus;
      competition: {
        id: string;
        slug: string;
        title: string;
        registrationEnd: string;
      };
    };
  }>;
}

@Injectable()
export class CompetitionsRegistrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: CompetitionEligibilityService,
  ) {}

  async registerIndividual(
    authUser: SessionAuthenticatedUser,
    slug: string,
    referenceDate: Date = new Date(),
  ): Promise<{ registration: IndividualRegistrationResponse }> {
    try {
      const registration = await this.prisma.$transaction(async (tx) => {
        const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
          tx,
          slug,
        );

        this.eligibilityService.assertCompetitionAllowsIndividual(competition);
        this.eligibilityService.assertWithinRegistrationWindow(competition, referenceDate);
        await this.eligibilityService.assertUserEligibleForCompetition(
          tx,
          authUser.id,
          competition.id,
        );

        await this.eligibilityService.assertUserHasNoDisqualifiedParticipation(
          tx,
          competition.id,
          authUser.id,
        );

        const existingRegistration = await tx.competitionRegistration.findFirst({
          where: {
            competitionId: competition.id,
            userId: authUser.id,
            registrationType: CompetitionRegistrationType.INDIVIDUAL,
            status: CompetitionRegistrationStatus.REGISTERED,
          },
          select: {
            id: true,
          },
        });

        if (existingRegistration) {
          throw new ConflictException('You are already registered for this competition.');
        }

        const acceptedTeamMembership = await tx.competitionTeamMember.findFirst({
          where: {
            competitionId: competition.id,
            userId: authUser.id,
            status: CompetitionTeamMemberStatus.ACCEPTED,
          },
          select: { id: true },
        });

        if (acceptedTeamMembership) {
          throw new ConflictException(
            'You cannot register individually while you are an accepted member of a team in this competition.',
          );
        }

        await this.eligibilityService.assertCompetitionHasCapacity(tx, competition);

        const created = await tx.competitionRegistration.create({
          data: {
            competitionId: competition.id,
            registrationType: CompetitionRegistrationType.INDIVIDUAL,
            userId: authUser.id,
            teamId: null,
            status: CompetitionRegistrationStatus.REGISTERED,
            registeredAt: referenceDate,
          },
          select: {
            id: true,
            competitionId: true,
            registrationType: true,
            status: true,
            registeredAt: true,
            withdrawnAt: true,
            withdrawalReason: true,
          },
        });

        return {
          id: created.id,
          competitionId: created.competitionId,
          registrationType: created.registrationType,
          status: created.status,
          registeredAt: created.registeredAt.toISOString(),
          withdrawnAt: created.withdrawnAt ? created.withdrawnAt.toISOString() : null,
          withdrawalReason: created.withdrawalReason,
          competition: {
            id: competition.id,
            slug: competition.slug,
            title: competition.title,
          },
        };
      });

      return { registration };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('You are already registered for this competition.');
      }
      throw error;
    }
  }

  async withdrawIndividual(
    authUser: SessionAuthenticatedUser,
    slug: string,
    dto: WithdrawCompetitionDto,
    referenceDate: Date = new Date(),
  ): Promise<{ registration: IndividualRegistrationResponse }> {
    const registration = await this.prisma.$transaction(async (tx) => {
      const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
        tx,
        slug,
      );

      if (referenceDate.getTime() >= competition.registrationEnd.getTime()) {
        throw new ConflictException(
          'Competition registration window has closed; withdrawal is no longer permitted.',
        );
      }

      const activeRegistration = await tx.competitionRegistration.findFirst({
        where: {
          competitionId: competition.id,
          userId: authUser.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        select: { id: true },
      });

      if (!activeRegistration) {
        throw new NotFoundException('Active individual registration not found.');
      }

      const transition = await tx.competitionRegistration.updateMany({
        where: {
          id: activeRegistration.id,
          userId: authUser.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
          status: CompetitionRegistrationStatus.REGISTERED,
        },
        data: {
          status: CompetitionRegistrationStatus.WITHDRAWN,
          withdrawnAt: referenceDate,
          withdrawalReason: dto.reason ?? null,
        },
      });

      if (transition.count !== 1) {
        throw new ConflictException(
          'Registration was already withdrawn or modified concurrently. Please refresh.',
        );
      }

      const updated = await tx.competitionRegistration.findUniqueOrThrow({
        where: { id: activeRegistration.id },
        select: {
          id: true,
          competitionId: true,
          registrationType: true,
          status: true,
          registeredAt: true,
          withdrawnAt: true,
          withdrawalReason: true,
        },
      });

      return {
        id: updated.id,
        competitionId: updated.competitionId,
        registrationType: updated.registrationType,
        status: updated.status,
        registeredAt: updated.registeredAt.toISOString(),
        withdrawnAt: updated.withdrawnAt ? updated.withdrawnAt.toISOString() : null,
        withdrawalReason: updated.withdrawalReason,
        competition: {
          id: competition.id,
          slug: competition.slug,
          title: competition.title,
        },
      };
    });

    return { registration };
  }

  async getMyRegistrations(
    authUser: SessionAuthenticatedUser,
    referenceDate: Date = new Date(),
  ): Promise<MyRegistrationsResponse> {
    const [individualRecords, teamMemberRecords, incomingInviteRecords] =
      await this.prisma.$transaction([
        this.prisma.competitionRegistration.findMany({
        where: {
          userId: authUser.id,
          registrationType: CompetitionRegistrationType.INDIVIDUAL,
        },
        orderBy: [{ registeredAt: 'desc' }, { id: 'desc' }],
        take: 50,
        select: {
          id: true,
          registrationType: true,
          status: true,
          registeredAt: true,
          withdrawnAt: true,
          withdrawalReason: true,
          competition: {
            select: {
              id: true,
              slug: true,
              title: true,
              participationMode: true,
              status: true,
              registrationStart: true,
              registrationEnd: true,
              competitionStart: true,
              submissionEnd: true,
              judgingStart: true,
              judgingEnd: true,
              competitionEnd: true,
            },
          },
        },
      }),
      this.prisma.competitionTeamMember.findMany({
        where: {
          userId: authUser.id,
          status: CompetitionTeamMemberStatus.ACCEPTED,
        },
        orderBy: [{ respondedAt: 'desc' }, { id: 'desc' }],
        take: 50,
        select: {
          id: true,
          role: true,
          status: true,
          respondedAt: true,
            team: {
              select: {
                id: true,
                name: true,
                status: true,
                competition: {
                  select: {
                    id: true,
                    slug: true,
                    title: true,
                  },
                },
              },
            },
          },
        }),
        this.prisma.competitionTeamMember.findMany({
          where: {
            userId: authUser.id,
            status: CompetitionTeamMemberStatus.INVITED,
            team: {
              status: CompetitionTeamStatus.FORMING,
              competition: {
                status: CompetitionStatus.PUBLISHED,
              },
            },
          },
          orderBy: [{ invitedAt: 'desc' }, { id: 'desc' }],
          take: 50,
          select: {
            id: true,
            role: true,
            status: true,
            invitedAt: true,
            team: {
              select: {
                id: true,
                name: true,
                status: true,
                competition: {
                  select: {
                    id: true,
                    slug: true,
                    title: true,
                    registrationEnd: true,
                  },
                },
              },
            },
          },
        }),
      ]);

    return {
      individualRegistrations: individualRecords.map((record) => ({
        id: record.id,
        registrationType: record.registrationType,
        status: record.status,
        registeredAt: record.registeredAt.toISOString(),
        withdrawnAt: record.withdrawnAt ? record.withdrawnAt.toISOString() : null,
        withdrawalReason: record.withdrawalReason,
        competition: {
          id: record.competition.id,
          slug: record.competition.slug,
          title: record.competition.title,
          participationMode: record.competition.participationMode,
          status: record.competition.status,
          phase:
            record.competition.status === CompetitionStatus.PUBLISHED
              ? calculateCompetitionPhase(record.competition, referenceDate)
              : null,
          registrationStart: record.competition.registrationStart.toISOString(),
          registrationEnd: record.competition.registrationEnd.toISOString(),
          competitionStart: record.competition.competitionStart.toISOString(),
          competitionEnd: record.competition.competitionEnd.toISOString(),
        },
      })),
      teamMemberships: teamMemberRecords.map((member) => ({
        id: member.id,
        role: member.role,
        status: member.status,
        respondedAt: member.respondedAt ? member.respondedAt.toISOString() : null,
        team: member.team,
      })),
      incomingTeamInvitations: incomingInviteRecords.map((invite) => ({
        id: invite.id,
        role: invite.role,
        status: invite.status,
        invitedAt: invite.invitedAt.toISOString(),
        team: {
          id: invite.team.id,
          name: invite.team.name,
          status: invite.team.status,
          competition: {
            id: invite.team.competition.id,
            slug: invite.team.competition.slug,
            title: invite.team.competition.title,
            registrationEnd: invite.team.competition.registrationEnd.toISOString(),
          },
        },
      })),
    };
  }
}
