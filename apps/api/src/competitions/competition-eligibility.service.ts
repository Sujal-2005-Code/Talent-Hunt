import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountStatus,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionTeamMemberStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { computeOnboardingCompletion } from '../onboarding/onboarding-status.utils';
import { PrismaService } from '../prisma/prisma.service';
import { type PlatformRole, resolvePermissionsForRoles } from '../rbac/rbac.catalog';

const SLUG_FORMAT_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface LockedCompetitionRow {
  id: string;
  slug: string;
  title: string;
  status: CompetitionStatus;
  participationMode: CompetitionParticipationMode;
  minTeamSize: number;
  maxTeamSize: number;
  maxParticipants: number | null;
  registrationStart: Date;
  registrationEnd: Date;
  competitionStart: Date;
  submissionEnd: Date;
  judgingStart: Date;
  judgingEnd: Date;
}

@Injectable()
export class CompetitionEligibilityService {
  constructor(private readonly prisma: PrismaService) {}

  async lockPublishedCompetitionBySlugForUpdate(
    tx: Prisma.TransactionClient,
    rawSlug: string,
  ): Promise<LockedCompetitionRow> {
    const normalizedSlug = rawSlug.trim().toLowerCase();
    if (
      normalizedSlug.length < 3 ||
      normalizedSlug.length > 120 ||
      !SLUG_FORMAT_REGEX.test(normalizedSlug)
    ) {
      throw new NotFoundException('Competition not found.');
    }

    const rows = await tx.$queryRaw<LockedCompetitionRow[]>`
      SELECT
        id,
        slug,
        title,
        status,
        participation_mode AS "participationMode",
        min_team_size AS "minTeamSize",
        max_team_size AS "maxTeamSize",
        max_participants AS "maxParticipants",
        registration_start AS "registrationStart",
        registration_end AS "registrationEnd",
        competition_start AS "competitionStart",
        submission_end AS "submissionEnd",
        judging_start AS "judgingStart",
        judging_end AS "judgingEnd"
      FROM competitions
      WHERE slug = ${normalizedSlug}
      FOR UPDATE
    `;

    const competition = rows[0];
    if (!competition || competition.status !== CompetitionStatus.PUBLISHED) {
      throw new NotFoundException('Competition not found.');
    }

    return competition;
  }

  assertWithinRegistrationWindow(
    competition: Pick<LockedCompetitionRow, 'registrationStart' | 'registrationEnd'>,
    now: Date = new Date(),
  ): void {
    const nowMs = now.getTime();
    const startMs = competition.registrationStart.getTime();
    const endMs = competition.registrationEnd.getTime();

    if (nowMs < startMs) {
      throw new ConflictException('Competition registration has not opened yet.');
    }

    if (nowMs >= endMs) {
      throw new ConflictException('Competition registration window has closed.');
    }
  }

  assertWithinSubmissionWindow(
    competition: Pick<LockedCompetitionRow, 'competitionStart' | 'submissionEnd'>,
    now: Date = new Date(),
  ): void {
    const nowMs = now.getTime();
    const startMs = competition.competitionStart.getTime();
    const endMs = competition.submissionEnd.getTime();

    if (nowMs < startMs) {
      throw new ConflictException('Competition submission window has not opened yet.');
    }

    if (nowMs >= endMs) {
      throw new ConflictException('Competition submission window has closed.');
    }
  }

  assertWithinEffectiveSubmissionWindow(
    competition: Pick<LockedCompetitionRow, 'competitionStart' | 'submissionEnd' | 'judgingStart'>,
    reopenUntil: Date | null,
    now: Date = new Date(),
  ): void {
    if (reopenUntil === null) {
      this.assertWithinSubmissionWindow(competition, now);
      return;
    }

    const nowMs = now.getTime();
    if (nowMs >= reopenUntil.getTime()) {
      throw new ConflictException('Competition submission reopening window has expired.');
    }

    if (nowMs >= competition.judgingStart.getTime()) {
      throw new ConflictException('Competition judging has started; submission editing is closed.');
    }
  }

  assertCompetitionAllowsIndividual(
    competition: Pick<LockedCompetitionRow, 'participationMode'>,
  ): void {
    if (
      competition.participationMode !== CompetitionParticipationMode.INDIVIDUAL &&
      competition.participationMode !== CompetitionParticipationMode.BOTH
    ) {
      throw new BadRequestException('This competition requires team participation.');
    }
  }

  async assertUserEligibleForCompetition(
    tx: Prisma.TransactionClient,
    userId: string,
    competitionId: string,
  ): Promise<void> {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        status: true,
        emailVerified: true,
        userRoles: {
          select: {
            role: {
              select: {
                name: true,
              },
            },
          },
        },
        userProfile: {
          select: {
            commonStatus: true,
          },
        },
        talentProfile: {
          select: {
            onboardingStatus: true,
            skills: {
              select: {
                skill: {
                  select: {
                    id: true,
                    isActive: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user || user.status !== AccountStatus.ACTIVE) {
      throw new ForbiddenException('Your account must be active to participate in competitions.');
    }

    if (!user.emailVerified) {
      throw new ForbiddenException('Please verify your email address before registering.');
    }

    const roles: PlatformRole[] = user.userRoles.map((assignment) => assignment.role.name);
    if (!roles.includes(UserRole.TALENT)) {
      throw new ForbiddenException('A TALENT role is required to participate in competitions.');
    }

    const permissions = resolvePermissionsForRoles(roles);
    if (!permissions.includes('competition:participate')) {
      throw new ForbiddenException('You do not have permission to participate in competitions.');
    }

    const onboarding = computeOnboardingCompletion({
      roles,
      commonStatus: user.userProfile?.commonStatus,
      talentStatus: user.talentProfile?.onboardingStatus,
    });

    if (!onboarding.isComplete) {
      throw new ForbiddenException(
        'Please complete your profile and talent onboarding before registering.',
      );
    }

    const eligibleSkills = await tx.competitionEligibleSkill.findMany({
      where: { competitionId },
      select: { skillId: true },
    });

    if (eligibleSkills.length > 0) {
      const eligibleSkillSet = new Set(eligibleSkills.map((entry) => entry.skillId));
      const userActiveSkillIds = (user.talentProfile?.skills ?? [])
        .filter((entry) => entry.skill.isActive)
        .map((entry) => entry.skill.id);

      const hasOverlap = userActiveSkillIds.some((skillId) => eligibleSkillSet.has(skillId));
      if (!hasOverlap) {
        throw new BadRequestException(
          'Your profile must include at least one eligible skill for this competition.',
        );
      }
    }
  }

  async assertCompetitionHasCapacity(
    tx: Prisma.TransactionClient,
    competition: Pick<LockedCompetitionRow, 'id' | 'maxParticipants'>,
  ): Promise<void> {
    if (competition.maxParticipants === null) {
      return;
    }

    const occupiedCount = await tx.competitionRegistration.count({
      where: {
        competitionId: competition.id,
        status: {
          in: [
            CompetitionRegistrationStatus.REGISTERED,
            CompetitionRegistrationStatus.DISQUALIFIED,
          ],
        },
      },
    });

    if (occupiedCount >= competition.maxParticipants) {
      throw new ConflictException('Competition has reached maximum participant capacity.');
    }
  }

  async assertUserHasNoDisqualifiedParticipation(
    tx: Prisma.TransactionClient,
    competitionId: string,
    userId: string,
  ): Promise<void> {
    const disqualifiedIndividual = await tx.competitionRegistration.findFirst({
      where: {
        competitionId,
        userId,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        status: CompetitionRegistrationStatus.DISQUALIFIED,
      },
      select: { id: true },
    });

    if (disqualifiedIndividual) {
      throw new ForbiddenException(
        'You have been disqualified from this competition and cannot participate.',
      );
    }

    const disqualifiedTeamMembership = await tx.competitionTeamMember.findFirst({
      where: {
        competitionId,
        userId,
        status: CompetitionTeamMemberStatus.ACCEPTED,
        team: {
          registrations: {
            some: {
              registrationType: CompetitionRegistrationType.TEAM,
              status: CompetitionRegistrationStatus.DISQUALIFIED,
            },
          },
        },
      },
      select: { id: true },
    });

    if (disqualifiedTeamMembership) {
      throw new ForbiddenException(
        'You belong to a disqualified team in this competition and cannot participate.',
      );
    }
  }
}
