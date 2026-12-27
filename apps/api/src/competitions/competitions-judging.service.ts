import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountStatus,
  CompetitionJudgeStatus,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionStatus,
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
  JudgeConflictDeclarationStatus,
  JudgingAuditAction,
  Prisma,
  SubmissionJudgeAssignmentStatus,
  SubmissionScoreRevisionStatus,
  SubmissionScoreRevisionType,
  UserRole,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import { CompetitionEligibilityService } from './competition-eligibility.service';
import type { AddCompetitionJudgeDto } from './dto/add-competition-judge.dto';
import type { AssignSubmissionJudgeDto } from './dto/assign-submission-judge.dto';
import type {
  CorrectedCriterionScoreContract,
  CorrectSubmissionScoreDto,
  CorrectSubmissionScoreResponseContract,
} from './dto/correct-submission-score.dto';
import type { DeclareJudgeConflictDto } from './dto/declare-judge-conflict.dto';
import type { ListEligibleJudgesQueryDto } from './dto/list-eligible-judges-query.dto';
import type { RemoveCompetitionJudgeDto } from './dto/remove-competition-judge.dto';
import type { RemoveSubmissionJudgeDto } from './dto/remove-submission-judge.dto';
import type { ResolveJudgeConflictDto } from './dto/resolve-judge-conflict.dto';
import type { UpsertScoreDraftDto } from './dto/upsert-score-draft.dto';

const ID_FORMAT_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
export const MINIMUM_JUDGES_PER_SUBMISSION = 2;

const ACTIVE_ASSIGNMENT_STATUSES: readonly SubmissionJudgeAssignmentStatus[] = [
  SubmissionJudgeAssignmentStatus.ASSIGNED,
  SubmissionJudgeAssignmentStatus.IN_PROGRESS,
  SubmissionJudgeAssignmentStatus.COMPLETED,
];

export interface CompetitionJudgeResponse {
  id: string;
  competitionId: string;
  userId: string;
  fullName: string;
  email: string;
  status: CompetitionJudgeStatus;
  assignedById: string | null;
  removedAt: string | null;
  removedById: string | null;
  removedReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EligibleJudgeCandidateResponse {
  userId: string;
  fullName: string;
  email: string;
  username: string | null;
}

export interface ListEligibleJudgesResponse {
  judges: EligibleJudgeCandidateResponse[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface SubmissionJudgeAssignmentResponse {
  id: string;
  competitionId: string;
  submissionId: string;
  competitionJudgeId: string;
  judgeUserId: string;
  status: SubmissionJudgeAssignmentStatus;
  assignedById: string | null;
  removedAt: string | null;
  removedById: string | null;
  removedReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubmissionAssignmentMutationResponse {
  assignment: SubmissionJudgeAssignmentResponse;
  replacementAssignment?: SubmissionJudgeAssignmentResponse;
  activeJudgeCount: number;
  minimumRequiredJudges: number;
  meetsMinimumJudges: boolean;
}

export interface AdminSubmissionJudgeAssignmentItem {
  id: string;
  competitionId: string;
  submissionId: string;
  competitionJudgeId: string;
  judgeUserId: string;
  judgeFullName: string;
  judgeEmail: string;
  status: SubmissionJudgeAssignmentStatus;
  assignedById: string | null;
  removedAt: string | null;
  removedById: string | null;
  removedReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListSubmissionJudgeAssignmentsResponse {
  submissionId: string;
  assignments: AdminSubmissionJudgeAssignmentItem[];
  activeJudgeCount: number;
  minimumRequiredJudges: number;
  meetsMinimumJudges: boolean;
}

export interface AdminScoreRevisionSummary {
  id: string;
  revisionNumber: number;
  revisionType: SubmissionScoreRevisionType;
  status: SubmissionScoreRevisionStatus;
  previousRevisionId: string | null;
  weightedScore: string;
  overallComment: string | null;
  correctionReason: string | null;
  createdAt: string;
}

export interface AdminSubmissionFinalizedScoreItem {
  submissionScoreId: string;
  assignmentId: string;
  assignmentStatus: SubmissionJudgeAssignmentStatus;
  judgeLabel: string;
  currentRevision: AdminScoreRevisionSummary;
  criterionScores: CorrectedCriterionScoreContract[];
}

export interface ListAdminSubmissionScoresResponse {
  competitionId: string;
  submissionId: string;
  competitionStatus: CompetitionStatus;
  judgingStart: string;
  submissionStatus: CompetitionSubmissionStatus;
  scores: AdminSubmissionFinalizedScoreItem[];
}

export interface JudgeConflictDeclarationResponse {
  id: string;
  competitionId: string;
  submissionId: string;
  assignmentId: string;
  judgeId: string;
  judgeUserId: string;
  reason: string;
  status: JudgeConflictDeclarationStatus;
  reviewedById: string | null;
  resolutionNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface JudgeCompetitionSummaryResponse {
  id: string;
  slug: string;
  title: string;
  judgingStart: string;
  judgingEnd: string;
}

export interface JudgeActiveCriterionResponse {
  id: string;
  name: string;
  description: string | null;
  maxScore: number;
  weightBps: number;
  sortOrder: number;
  isRequired: boolean;
}

export interface JudgeLockedMediaItemResponse {
  mediaAssetId: string;
  sortOrder: number;
  resourceType: string;
  category: string;
  secureUrl: string | null;
  thumbnailUrl: string | null;
  mimeType: string;
  width: number | null;
  height: number | null;
  durationSec: number | null;
}

export interface JudgeLockedVersionResponse {
  id: string;
  versionNumber: number;
  title: string;
  summary: string;
  description: string | null;
  externalLinks: unknown[];
  media: JudgeLockedMediaItemResponse[];
  submittedAt: string;
}

export interface JudgeScoreItemResponse {
  criterionId: string;
  rawScore: number;
  comment: string | null;
}

export interface JudgeOwnScoreResponse {
  id: string;
  status: 'NONE' | 'DRAFT' | 'FINALIZED';
  hasDraft: boolean;
  isFinalized: boolean;
  weightedScore: string | null;
  revisionNumber: number | null;
  finalizedAt: string | null;
  overallComment: string | null;
  items: JudgeScoreItemResponse[];
  updatedAt: string;
}

export interface JudgeFinalizedRevisionResponse {
  id: string;
  submissionScoreId: string;
  revisionNumber: number;
  revisionType: SubmissionScoreRevisionType;
  status: SubmissionScoreRevisionStatus;
  weightedScore: string;
  overallComment: string | null;
  createdAt: string;
}

export interface JudgeFinalizeScoreResponse extends JudgeAssignedSubmissionDetailResponse {
  finalizedRevision: JudgeFinalizedRevisionResponse;
}

export interface JudgeAssignedSubmissionResponse {
  submissionId: string;
  assignmentId: string;
  assignmentStatus: SubmissionJudgeAssignmentStatus;
  lockedVersion: JudgeLockedVersionResponse;
  scoreStatus: 'NONE' | 'DRAFT' | 'FINALIZED';
  hasDraft: boolean;
  isFinalized: boolean;
  score: JudgeOwnScoreResponse | null;
}

export interface JudgeAssignedSubmissionsListResponse {
  competition: JudgeCompetitionSummaryResponse;
  criteria: JudgeActiveCriterionResponse[];
  submissions: JudgeAssignedSubmissionResponse[];
}

export interface JudgeAssignedSubmissionDetailResponse {
  competition: JudgeCompetitionSummaryResponse;
  criteria: JudgeActiveCriterionResponse[];
  submission: JudgeAssignedSubmissionResponse;
}

@Injectable()
export class CompetitionsJudgingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: CompetitionEligibilityService,
  ) {}

  async addCompetitionJudge(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    dto: AddCompetitionJudgeDto,
  ): Promise<{ judge: CompetitionJudgeResponse }> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');

    return this.prisma.$transaction(async (tx) => {
      const competition = await this.lockCompetitionAndAuthorizeAdmin(tx, authUser, competitionId);

      if (
        competition.status !== CompetitionStatus.DRAFT &&
        competition.status !== CompetitionStatus.PUBLISHED
      ) {
        throw new ConflictException(
          `Judges cannot be added when competition status is ${competition.status}.`,
        );
      }

      const targetUser = await tx.user.findUnique({
        where: { id: dto.userId },
        select: {
          id: true,
          fullName: true,
          email: true,
          status: true,
          emailVerified: true,
          role: true,
          userRoles: {
            select: {
              role: { select: { name: true } },
            },
          },
        },
      });

      if (!targetUser) {
        throw new NotFoundException('Target judge user not found.');
      }

      const hasJudgeRole =
        targetUser.role === UserRole.JUDGE ||
        targetUser.userRoles.some((entry) => entry.role.name === UserRole.JUDGE);

      if (!hasJudgeRole) {
        throw new BadRequestException('Only users holding the JUDGE role can be added.');
      }

      if (targetUser.status !== AccountStatus.ACTIVE || !targetUser.emailVerified) {
        throw new ConflictException('Judge account must be ACTIVE and email-verified.');
      }

      const existing = await tx.competitionJudge.findUnique({
        where: {
          competitionId_userId: {
            competitionId: competition.id,
            userId: targetUser.id,
          },
        },
      });

      if (existing) {
        if (existing.status === CompetitionJudgeStatus.ACTIVE) {
          throw new ConflictException('User is already an active judge in this competition.');
        }
        throw new ConflictException(
          'Removed judge cannot be reactivated; historical judge membership is preserved.',
        );
      }

      const created = await tx.competitionJudge.create({
        data: {
          competitionId: competition.id,
          userId: targetUser.id,
          status: CompetitionJudgeStatus.ACTIVE,
          assignedById: authUser.id,
        },
        include: {
          user: { select: { fullName: true, email: true } },
        },
      });

      await tx.judgingAuditLog.create({
        data: {
          competitionId: competition.id,
          actorUserId: authUser.id,
          action: JudgingAuditAction.JUDGE_ADDED,
          metadata: {
            competitionJudgeId: created.id,
            judgeUserId: targetUser.id,
          },
        },
      });

      return { judge: this.toJudgeResponse(created) };
    });
  }

  async listCompetitionJudges(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
  ): Promise<{ judges: CompetitionJudgeResponse[] }> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');

    const competition = await this.prisma.competition.findUnique({
      where: { id: competitionId },
      select: { id: true, createdById: true },
    });

    if (!competition) {
      throw new NotFoundException('Competition not found.');
    }

    this.assertCanManageCompetition(authUser, competition.createdById);

    const judges = await this.prisma.competitionJudge.findMany({
      where: { competitionId: competition.id },
      include: { user: { select: { fullName: true, email: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });

    return { judges: judges.map((judge) => this.toJudgeResponse(judge)) };
  }

  async listEligibleJudges(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    query: ListEligibleJudgesQueryDto,
  ): Promise<ListEligibleJudgesResponse> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');

    const competition = await this.prisma.competition.findUnique({
      where: { id: competitionId },
      select: { id: true, status: true, createdById: true },
    });

    if (!competition) {
      throw new NotFoundException('Competition not found.');
    }

    this.assertCanManageCompetition(authUser, competition.createdById);

    if (
      competition.status !== CompetitionStatus.DRAFT &&
      competition.status !== CompetitionStatus.PUBLISHED
    ) {
      throw new ConflictException(
        `Judges cannot be added when competition status is ${competition.status}.`,
      );
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = {
      status: AccountStatus.ACTIVE,
      emailVerified: true,
      OR: [{ role: UserRole.JUDGE }, { userRoles: { some: { role: { name: UserRole.JUDGE } } } }],
      competitionJudges: {
        none: {
          competitionId: competition.id,
        },
      },
      ...(query.search
        ? {
            AND: [
              {
                OR: [
                  { fullName: { contains: query.search, mode: 'insensitive' } },
                  { email: { contains: query.search, mode: 'insensitive' } },
                  {
                    userProfile: {
                      is: { username: { contains: query.search, mode: 'insensitive' } },
                    },
                  },
                ],
              },
            ],
          }
        : {}),
    };

    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          fullName: true,
          email: true,
          userProfile: {
            select: {
              username: true,
            },
          },
        },
      }),
    ]);

    return {
      judges: users.map((user) => ({
        userId: user.id,
        fullName: user.fullName,
        email: user.email,
        username: user.userProfile?.username ?? null,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async listSubmissionJudgeAssignments(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    rawSubmissionId: string,
  ): Promise<ListSubmissionJudgeAssignmentsResponse> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');
    const submissionId = this.validateId(rawSubmissionId, 'submission');

    const competition = await this.prisma.competition.findUnique({
      where: { id: competitionId },
      select: { id: true, createdById: true },
    });

    if (!competition) {
      throw new NotFoundException('Competition not found.');
    }

    this.assertCanManageCompetition(authUser, competition.createdById);

    const submission = await this.prisma.competitionSubmission.findUnique({
      where: { id: submissionId },
      select: { id: true, competitionId: true },
    });

    if (!submission || submission.competitionId !== competition.id) {
      throw new NotFoundException('Submission not found.');
    }

    const records = await this.prisma.submissionJudgeAssignment.findMany({
      where: {
        competitionId: competition.id,
        submissionId: submission.id,
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        competitionId: true,
        submissionId: true,
        competitionJudgeId: true,
        status: true,
        assignedById: true,
        removedAt: true,
        removedById: true,
        removedReason: true,
        createdAt: true,
        updatedAt: true,
        competitionJudge: {
          select: {
            userId: true,
            user: {
              select: {
                fullName: true,
                email: true,
              },
            },
          },
        },
      },
    });

    const activeJudgeCount = records.filter((item) =>
      ACTIVE_ASSIGNMENT_STATUSES.includes(item.status),
    ).length;

    return {
      submissionId: submission.id,
      assignments: records.map((item) => ({
        id: item.id,
        competitionId: item.competitionId,
        submissionId: item.submissionId,
        competitionJudgeId: item.competitionJudgeId,
        judgeUserId: item.competitionJudge.userId,
        judgeFullName: item.competitionJudge.user.fullName,
        judgeEmail: item.competitionJudge.user.email,
        status: item.status,
        assignedById: item.assignedById,
        removedAt: item.removedAt ? item.removedAt.toISOString() : null,
        removedById: item.removedById,
        removedReason: item.removedReason,
        createdAt: item.createdAt.toISOString(),
        updatedAt: item.updatedAt.toISOString(),
      })),
      activeJudgeCount,
      minimumRequiredJudges: MINIMUM_JUDGES_PER_SUBMISSION,
      meetsMinimumJudges: activeJudgeCount >= MINIMUM_JUDGES_PER_SUBMISSION,
    };
  }

  async listAdminSubmissionFinalizedScores(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    rawSubmissionId: string,
  ): Promise<ListAdminSubmissionScoresResponse> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');
    const submissionId = this.validateId(rawSubmissionId, 'submission');

    const competition = await this.prisma.competition.findUnique({
      where: { id: competitionId },
      select: {
        id: true,
        createdById: true,
        status: true,
        judgingStart: true,
      },
    });

    if (!competition) {
      throw new NotFoundException('Competition not found.');
    }

    this.assertCanManageCompetition(authUser, competition.createdById);

    const submission = await this.prisma.competitionSubmission.findUnique({
      where: { id: submissionId },
      select: {
        id: true,
        competitionId: true,
        status: true,
        lockedVersionId: true,
        createdById: true,
        submittedById: true,
        registration: {
          select: {
            registrationType: true,
            userId: true,
            teamId: true,
            team: {
              select: {
                id: true,
                leaderId: true,
              },
            },
          },
        },
      },
    });

    if (!submission || submission.competitionId !== competition.id) {
      throw new NotFoundException('Submission not found.');
    }

    await this.assertNoAutomaticConflict(
      this.prisma,
      submission,
      submission.registration,
      submission.registration.team,
      authUser.id,
    );

    if (!submission.lockedVersionId) {
      return {
        competitionId: competition.id,
        submissionId: submission.id,
        competitionStatus: competition.status,
        judgingStart: competition.judgingStart.toISOString(),
        submissionStatus: submission.status,
        scores: [],
      };
    }

    const scoreRecords = await this.prisma.submissionScore.findMany({
      where: {
        competitionId: competition.id,
        submissionId: submission.id,
        lockedVersionId: submission.lockedVersionId,
        assignment: {
          status: SubmissionJudgeAssignmentStatus.COMPLETED,
        },
        revisions: {
          some: {
            status: SubmissionScoreRevisionStatus.FINALIZED,
          },
        },
      },
      orderBy: [{ assignment: { createdAt: 'asc' } }, { assignmentId: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        assignmentId: true,
        assignment: {
          select: {
            status: true,
          },
        },
        revisions: {
          where: {
            status: SubmissionScoreRevisionStatus.FINALIZED,
          },
          orderBy: [{ revisionNumber: 'desc' }],
          take: 1,
          select: {
            id: true,
            revisionNumber: true,
            revisionType: true,
            status: true,
            previousRevisionId: true,
            weightedScore: true,
            overallComment: true,
            correctionReason: true,
            createdAt: true,
            criterionScores: {
              orderBy: [{ criterionId: 'asc' }],
              select: {
                id: true,
                criterionId: true,
                criterionName: true,
                criterionMaxScore: true,
                criterionWeightBps: true,
                rawScore: true,
                comment: true,
              },
            },
          },
        },
      },
    });

    const scores: AdminSubmissionFinalizedScoreItem[] = [];
    let labelIndex = 0;

    for (const record of scoreRecords) {
      const currentRevision = record.revisions[0];
      if (!currentRevision) {
        continue;
      }
      labelIndex += 1;

      scores.push({
        submissionScoreId: record.id,
        assignmentId: record.assignmentId,
        assignmentStatus: record.assignment.status,
        judgeLabel: `Judge #${labelIndex}`,
        currentRevision: {
          id: currentRevision.id,
          revisionNumber: currentRevision.revisionNumber,
          revisionType: currentRevision.revisionType,
          status: currentRevision.status,
          previousRevisionId: currentRevision.previousRevisionId,
          weightedScore: currentRevision.weightedScore.toFixed(4),
          overallComment: currentRevision.overallComment,
          correctionReason: currentRevision.correctionReason,
          createdAt: currentRevision.createdAt.toISOString(),
        },
        criterionScores: currentRevision.criterionScores.map((cs) => ({
          id: cs.id,
          criterionId: cs.criterionId,
          criterionName: cs.criterionName,
          criterionMaxScore: cs.criterionMaxScore,
          criterionWeightBps: cs.criterionWeightBps,
          rawScore: cs.rawScore.toFixed(2),
          comment: cs.comment,
        })),
      });
    }

    return {
      competitionId: competition.id,
      submissionId: submission.id,
      competitionStatus: competition.status,
      judgingStart: competition.judgingStart.toISOString(),
      submissionStatus: submission.status,
      scores,
    };
  }

  async removeCompetitionJudge(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    rawJudgeUserId: string,
    dto: RemoveCompetitionJudgeDto = {},
    referenceDate?: Date,
  ): Promise<{ judge: CompetitionJudgeResponse }> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');
    const judgeUserId = this.validateId(rawJudgeUserId, 'judgeUserId');

    return this.prisma.$transaction(async (tx) => {
      const competition = await this.lockCompetitionAndAuthorizeAdmin(tx, authUser, competitionId);
      const effectiveDate = referenceDate ?? new Date();

      const lockedJudges = await tx.$queryRaw<
        Array<{ id: string; status: CompetitionJudgeStatus }>
      >`
        SELECT id, status
        FROM competition_judges
        WHERE competition_id = ${competition.id}
          AND user_id = ${judgeUserId}
        FOR UPDATE
      `;

      const judgeRow = lockedJudges[0];
      if (!judgeRow) {
        throw new NotFoundException('Competition judge not found.');
      }

      if (judgeRow.status === CompetitionJudgeStatus.REMOVED) {
        throw new ConflictException('Competition judge is already removed.');
      }

      // Lock all assignments for this judge in deterministic ID order
      const judgeAssignments = await tx.$queryRaw<
        Array<{
          id: string;
          submissionId: string;
          status: SubmissionJudgeAssignmentStatus;
        }>
      >`
        SELECT id, submission_id AS "submissionId", status
        FROM submission_judge_assignments
        WHERE competition_id = ${competition.id}
          AND competition_judge_id = ${judgeRow.id}
        ORDER BY id ASC
        FOR UPDATE
      `;

      const activeAssignments = judgeAssignments.filter((a) =>
        ACTIVE_ASSIGNMENT_STATUSES.includes(a.status),
      );

      for (const activeAssignment of activeAssignments) {
        const submissionAssignments = await tx.$queryRaw<
          Array<{ id: string; status: SubmissionJudgeAssignmentStatus }>
        >`
          SELECT id, status
          FROM submission_judge_assignments
          WHERE competition_id = ${competition.id}
            AND submission_id = ${activeAssignment.submissionId}
          ORDER BY id ASC
          FOR UPDATE
        `;
        const activeCount = submissionAssignments.filter((item) =>
          ACTIVE_ASSIGNMENT_STATUSES.includes(item.status),
        ).length;

        if (activeCount <= MINIMUM_JUDGES_PER_SUBMISSION) {
          throw new ConflictException(
            'Cannot remove judge from pool while required to maintain minimum 2 active judges on assigned submissions.',
          );
        }
      }

      for (const activeAssignment of activeAssignments) {
        await tx.submissionJudgeAssignment.update({
          where: { id: activeAssignment.id },
          data: {
            status: SubmissionJudgeAssignmentStatus.REMOVED,
            removedAt: effectiveDate,
            removedById: authUser.id,
            removedReason: dto.reason ?? 'Removed via competition judge pool removal',
          },
        });

        await tx.judgingAuditLog.create({
          data: {
            competitionId: competition.id,
            submissionId: activeAssignment.submissionId,
            assignmentId: activeAssignment.id,
            actorUserId: authUser.id,
            action: JudgingAuditAction.ASSIGNMENT_REMOVED,
            reason: dto.reason ?? 'Removed via competition judge pool removal',
            metadata: {
              competitionJudgeId: judgeRow.id,
              judgeUserId,
              viaPoolRemoval: true,
              afterJudgingEnd: effectiveDate.getTime() >= competition.judgingEnd.getTime(),
            },
          },
        });
      }

      const updated = await tx.competitionJudge.update({
        where: { id: judgeRow.id },
        data: {
          status: CompetitionJudgeStatus.REMOVED,
          removedAt: effectiveDate,
          removedById: authUser.id,
          removedReason: dto.reason ?? null,
        },
        include: { user: { select: { fullName: true, email: true } } },
      });

      await tx.judgingAuditLog.create({
        data: {
          competitionId: competition.id,
          actorUserId: authUser.id,
          action: JudgingAuditAction.JUDGE_REMOVED,
          reason: dto.reason ?? null,
          metadata: {
            competitionJudgeId: updated.id,
            judgeUserId,
            removedAssignmentCount: activeAssignments.length,
          },
        },
      });

      return { judge: this.toJudgeResponse(updated) };
    });
  }

  async assignJudgeToSubmission(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    rawSubmissionId: string,
    dto: AssignSubmissionJudgeDto,
    referenceDate?: Date,
  ): Promise<SubmissionAssignmentMutationResponse> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');
    const submissionId = this.validateId(rawSubmissionId, 'submission');

    try {
      return await this.prisma.$transaction(async (tx) => {
        const competition = await this.lockCompetitionAndAuthorizeAdmin(
          tx,
          authUser,
          competitionId,
        );
        const effectiveDate = referenceDate ?? new Date();

        if (competition.status !== CompetitionStatus.PUBLISHED) {
          throw new ConflictException(
            `Only PUBLISHED competitions can receive judge assignments (current status: ${competition.status}).`,
          );
        }

        if (effectiveDate.getTime() < competition.judgingStart.getTime()) {
          throw new ConflictException('Judges cannot be assigned before judgingStart.');
        }

        if (effectiveDate.getTime() >= competition.judgingEnd.getTime()) {
          throw new ConflictException('Cannot assign judges after judgingEnd.');
        }

        const context = await this.lockSubmissionHierarchy(tx, competition.id, submissionId);

        if (context.submission.status !== CompetitionSubmissionStatus.LOCKED) {
          throw new ConflictException(
            `Only LOCKED submissions can receive judge assignments (current status: ${context.submission.status}).`,
          );
        }

        const judge = await this.lockActiveEligibleJudge(tx, competition.id, dto.judgeUserId);

        await this.assertNoAutomaticConflict(
          tx,
          context.submission,
          context.registration,
          context.team,
          judge.userId,
        );

        await this.assertNoConfirmedOrPendingConflict(
          tx,
          competition.id,
          context.submission.id,
          judge.id,
        );

        const existingAssignments = await tx.$queryRaw<
          Array<{
            id: string;
            competitionJudgeId: string;
            status: SubmissionJudgeAssignmentStatus;
          }>
        >`
          SELECT id, competition_judge_id AS "competitionJudgeId", status
          FROM submission_judge_assignments
          WHERE competition_id = ${competition.id}
            AND submission_id = ${context.submission.id}
          ORDER BY id ASC
          FOR UPDATE
        `;

        if (existingAssignments.some((a) => a.competitionJudgeId === judge.id)) {
          throw new ConflictException('This judge has already been assigned to this submission.');
        }

        const created = await tx.submissionJudgeAssignment.create({
          data: {
            competitionId: competition.id,
            submissionId: context.submission.id,
            competitionJudgeId: judge.id,
            status: SubmissionJudgeAssignmentStatus.ASSIGNED,
            assignedById: authUser.id,
          },
          include: {
            competitionJudge: { select: { userId: true } },
          },
        });

        await tx.judgingAuditLog.create({
          data: {
            competitionId: competition.id,
            submissionId: context.submission.id,
            assignmentId: created.id,
            actorUserId: authUser.id,
            action: JudgingAuditAction.ASSIGNMENT_CREATED,
            metadata: {
              competitionJudgeId: judge.id,
              judgeUserId: judge.userId,
            },
          },
        });

        const activeJudgeCount =
          existingAssignments.filter((a) => ACTIVE_ASSIGNMENT_STATUSES.includes(a.status)).length +
          1;

        return {
          assignment: this.toAssignmentResponse(created),
          activeJudgeCount,
          minimumRequiredJudges: MINIMUM_JUDGES_PER_SUBMISSION,
          meetsMinimumJudges: activeJudgeCount >= MINIMUM_JUDGES_PER_SUBMISSION,
        };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This judge has already been assigned to this submission.');
      }
      throw error;
    }
  }

  async removeSubmissionJudge(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    rawSubmissionId: string,
    rawJudgeUserId: string,
    dto: RemoveSubmissionJudgeDto = {},
    referenceDate?: Date,
  ): Promise<SubmissionAssignmentMutationResponse> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');
    const submissionId = this.validateId(rawSubmissionId, 'submission');
    const judgeUserId = this.validateId(rawJudgeUserId, 'judgeUserId');

    if (dto.replacementJudgeUserId && dto.replacementJudgeUserId === judgeUserId) {
      throw new BadRequestException('Replacement judge must be different from the removed judge.');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const competition = await this.lockCompetitionAndAuthorizeAdmin(
          tx,
          authUser,
          competitionId,
        );
        const effectiveDate = referenceDate ?? new Date();
        const afterJudgingEnd = effectiveDate.getTime() >= competition.judgingEnd.getTime();

        const context = await this.lockSubmissionHierarchy(tx, competition.id, submissionId);

        const targetJudge = await tx.competitionJudge.findUnique({
          where: {
            competitionId_userId: {
              competitionId: competition.id,
              userId: judgeUserId,
            },
          },
          select: { id: true, userId: true },
        });

        if (!targetJudge) {
          throw new NotFoundException('Competition judge not found.');
        }

        let replacementJudge: { id: string; userId: string } | null = null;
        if (dto.replacementJudgeUserId) {
          if (competition.status !== CompetitionStatus.PUBLISHED) {
            throw new ConflictException(
              `Replacement assignments require PUBLISHED competition status (current status: ${competition.status}).`,
            );
          }
          if (context.submission.status !== CompetitionSubmissionStatus.LOCKED) {
            throw new ConflictException(
              `Replacement assignments require LOCKED submission status (current status: ${context.submission.status}).`,
            );
          }
          replacementJudge = await this.lockActiveEligibleJudge(
            tx,
            competition.id,
            dto.replacementJudgeUserId,
          );
          await this.assertNoAutomaticConflict(
            tx,
            context.submission,
            context.registration,
            context.team,
            replacementJudge.userId,
          );
          await this.assertNoConfirmedOrPendingConflict(
            tx,
            competition.id,
            context.submission.id,
            replacementJudge.id,
          );
        }

        const existingAssignments = await tx.$queryRaw<
          Array<{
            id: string;
            competitionJudgeId: string;
            status: SubmissionJudgeAssignmentStatus;
          }>
        >`
          SELECT id, competition_judge_id AS "competitionJudgeId", status
          FROM submission_judge_assignments
          WHERE competition_id = ${competition.id}
            AND submission_id = ${context.submission.id}
          ORDER BY id ASC
          FOR UPDATE
        `;

        const targetAssignment = existingAssignments.find(
          (a) => a.competitionJudgeId === targetJudge.id,
        );

        if (!targetAssignment) {
          throw new NotFoundException('Submission judge assignment not found.');
        }

        if (!ACTIVE_ASSIGNMENT_STATUSES.includes(targetAssignment.status)) {
          throw new ConflictException(
            `Assignment cannot be removed from status ${targetAssignment.status}.`,
          );
        }

        const currentActiveCount = existingAssignments.filter((a) =>
          ACTIVE_ASSIGNMENT_STATUSES.includes(a.status),
        ).length;

        if (!replacementJudge && currentActiveCount <= MINIMUM_JUDGES_PER_SUBMISSION) {
          throw new ConflictException(
            'Cannot remove judge: submission must retain at least 2 active judges unless a replacementJudgeUserId is provided.',
          );
        }

        if (
          replacementJudge &&
          existingAssignments.some((a) => a.competitionJudgeId === replacementJudge.id)
        ) {
          throw new ConflictException(
            'Replacement judge has already been assigned to this submission.',
          );
        }

        const removed = await tx.submissionJudgeAssignment.update({
          where: { id: targetAssignment.id },
          data: {
            status: SubmissionJudgeAssignmentStatus.REMOVED,
            removedAt: effectiveDate,
            removedById: authUser.id,
            removedReason: dto.reason ?? null,
          },
          include: {
            competitionJudge: { select: { userId: true } },
          },
        });

        await tx.judgingAuditLog.create({
          data: {
            competitionId: competition.id,
            submissionId: context.submission.id,
            assignmentId: removed.id,
            actorUserId: authUser.id,
            action: JudgingAuditAction.ASSIGNMENT_REMOVED,
            reason: dto.reason ?? null,
            metadata: {
              competitionJudgeId: targetJudge.id,
              judgeUserId: targetJudge.userId,
              replacementJudgeUserId: replacementJudge?.userId ?? null,
              afterJudgingEnd,
            },
          },
        });

        let replacementAssignment: SubmissionJudgeAssignmentResponse | undefined;
        let finalActiveCount = currentActiveCount - 1;

        if (replacementJudge) {
          const createdReplacement = await tx.submissionJudgeAssignment.create({
            data: {
              competitionId: competition.id,
              submissionId: context.submission.id,
              competitionJudgeId: replacementJudge.id,
              status: SubmissionJudgeAssignmentStatus.ASSIGNED,
              assignedById: authUser.id,
            },
            include: {
              competitionJudge: { select: { userId: true } },
            },
          });

          await tx.judgingAuditLog.create({
            data: {
              competitionId: competition.id,
              submissionId: context.submission.id,
              assignmentId: createdReplacement.id,
              actorUserId: authUser.id,
              action: JudgingAuditAction.ASSIGNMENT_CREATED,
              reason: dto.reason ?? null,
              metadata: {
                competitionJudgeId: replacementJudge.id,
                judgeUserId: replacementJudge.userId,
                replacesAssignmentId: removed.id,
                replacesJudgeUserId: targetJudge.userId,
                afterJudgingEnd,
                scoringWindowExtended: false,
              },
            },
          });

          replacementAssignment = this.toAssignmentResponse(createdReplacement);
          finalActiveCount += 1;
        }

        return {
          assignment: this.toAssignmentResponse(removed),
          ...(replacementAssignment ? { replacementAssignment } : {}),
          activeJudgeCount: finalActiveCount,
          minimumRequiredJudges: MINIMUM_JUDGES_PER_SUBMISSION,
          meetsMinimumJudges: finalActiveCount >= MINIMUM_JUDGES_PER_SUBMISSION,
        };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(
          'Replacement judge has already been assigned to this submission.',
        );
      }
      throw error;
    }
  }

  async declareConflict(
    authUser: SessionAuthenticatedUser,
    slug: string,
    dto: DeclareJudgeConflictDto,
    referenceDate?: Date,
  ): Promise<{ conflict: JudgeConflictDeclarationResponse }> {
    return this.prisma.$transaction(async (tx) => {
      const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
        tx,
        slug,
      );
      const effectiveDate = referenceDate ?? new Date();

      if (effectiveDate.getTime() < competition.judgingStart.getTime()) {
        throw new ConflictException('Judging has not started yet.');
      }

      if (effectiveDate.getTime() >= competition.judgingEnd.getTime()) {
        throw new ConflictException('Judging window has closed.');
      }

      const context = await this.lockSubmissionHierarchy(tx, competition.id, dto.submissionId);

      if (context.submission.status !== CompetitionSubmissionStatus.LOCKED) {
        throw new ConflictException('Only LOCKED submissions can have judging conflicts declared.');
      }

      const judge = await this.lockActiveEligibleJudge(tx, competition.id, authUser.id);

      const lockedAssignments = await tx.$queryRaw<
        Array<{ id: string; status: SubmissionJudgeAssignmentStatus }>
      >`
        SELECT id, status
        FROM submission_judge_assignments
        WHERE competition_id = ${competition.id}
          AND submission_id = ${context.submission.id}
          AND competition_judge_id = ${judge.id}
        FOR UPDATE
      `;

      const assignment = lockedAssignments[0];
      if (!assignment || !ACTIVE_ASSIGNMENT_STATUSES.includes(assignment.status)) {
        throw new NotFoundException('Active submission judge assignment not found.');
      }

      const existingConflict = await tx.judgeConflictDeclaration.findFirst({
        where: {
          assignmentId: assignment.id,
          status: {
            in: [
              JudgeConflictDeclarationStatus.PENDING_REVIEW,
              JudgeConflictDeclarationStatus.CONFIRMED_CONFLICT,
            ],
          },
        },
        select: { id: true, status: true },
      });

      if (existingConflict) {
        throw new ConflictException(
          `A conflict declaration (${existingConflict.status}) already exists for this assignment.`,
        );
      }

      const created = await tx.judgeConflictDeclaration.create({
        data: {
          competitionId: competition.id,
          submissionId: context.submission.id,
          assignmentId: assignment.id,
          judgeId: judge.id,
          reason: dto.reason,
          status: JudgeConflictDeclarationStatus.PENDING_REVIEW,
        },
        include: {
          judge: { select: { userId: true } },
        },
      });

      await tx.judgingAuditLog.create({
        data: {
          competitionId: competition.id,
          submissionId: context.submission.id,
          assignmentId: assignment.id,
          actorUserId: authUser.id,
          action: JudgingAuditAction.CONFLICT_DECLARED,
          reason: dto.reason,
          metadata: {
            conflictId: created.id,
            competitionJudgeId: judge.id,
            judgeUserId: authUser.id,
          },
        },
      });

      return { conflict: this.toConflictResponse(created) };
    });
  }

  async listMyConflicts(
    authUser: SessionAuthenticatedUser,
    slug: string,
  ): Promise<{ conflicts: JudgeConflictDeclarationResponse[] }> {
    const normalizedSlug = slug.trim().toLowerCase();
    const competition = await this.prisma.competition.findUnique({
      where: { slug: normalizedSlug },
      select: { id: true, status: true },
    });

    if (!competition || competition.status !== CompetitionStatus.PUBLISHED) {
      throw new NotFoundException('Competition not found.');
    }

    const judge = await this.prisma.competitionJudge.findUnique({
      where: {
        competitionId_userId: {
          competitionId: competition.id,
          userId: authUser.id,
        },
      },
      select: { id: true },
    });

    if (!judge) {
      throw new ForbiddenException('You are not registered as a judge for this competition.');
    }

    const conflicts = await this.prisma.judgeConflictDeclaration.findMany({
      where: {
        competitionId: competition.id,
        judgeId: judge.id,
      },
      include: { judge: { select: { userId: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    return { conflicts: conflicts.map((item) => this.toConflictResponse(item)) };
  }

  async listCompetitionConflicts(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
  ): Promise<{ conflicts: JudgeConflictDeclarationResponse[] }> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');

    const competition = await this.prisma.competition.findUnique({
      where: { id: competitionId },
      select: { id: true, createdById: true },
    });

    if (!competition) {
      throw new NotFoundException('Competition not found.');
    }

    this.assertCanManageCompetition(authUser, competition.createdById);

    const conflicts = await this.prisma.judgeConflictDeclaration.findMany({
      where: { competitionId: competition.id },
      include: { judge: { select: { userId: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    return { conflicts: conflicts.map((item) => this.toConflictResponse(item)) };
  }

  async resolveConflict(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    rawConflictId: string,
    dto: ResolveJudgeConflictDto,
    referenceDate?: Date,
  ): Promise<{
    conflict: JudgeConflictDeclarationResponse;
    assignmentStatus: SubmissionJudgeAssignmentStatus;
    accessRestored: boolean;
  }> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');
    const conflictId = this.validateId(rawConflictId, 'conflict');

    return this.prisma.$transaction(async (tx) => {
      const competition = await this.lockCompetitionAndAuthorizeAdmin(tx, authUser, competitionId);
      const effectiveDate = referenceDate ?? new Date();

      const conflictMeta = await tx.judgeConflictDeclaration.findUnique({
        where: { id: conflictId },
        select: {
          id: true,
          competitionId: true,
          submissionId: true,
          assignmentId: true,
          judgeId: true,
        },
      });

      if (!conflictMeta || conflictMeta.competitionId !== competition.id) {
        throw new NotFoundException('Conflict declaration not found.');
      }

      const context = await this.lockSubmissionHierarchy(
        tx,
        competition.id,
        conflictMeta.submissionId,
      );

      await tx.$queryRaw`
        SELECT id
        FROM competition_judges
        WHERE id = ${conflictMeta.judgeId}
          AND competition_id = ${competition.id}
        FOR UPDATE
      `;

      const lockedAssignments = await tx.$queryRaw<
        Array<{
          id: string;
          competitionJudgeId: string;
          status: SubmissionJudgeAssignmentStatus;
        }>
      >`
        SELECT id, competition_judge_id AS "competitionJudgeId", status
        FROM submission_judge_assignments
        WHERE id = ${conflictMeta.assignmentId}
          AND competition_id = ${competition.id}
        FOR UPDATE
      `;

      const assignment = lockedAssignments[0];
      if (!assignment) {
        throw new NotFoundException('Submission judge assignment not found.');
      }

      const lockedConflicts = await tx.$queryRaw<
        Array<{ id: string; status: JudgeConflictDeclarationStatus }>
      >`
        SELECT id, status
        FROM judge_conflict_declarations
        WHERE id = ${conflictMeta.id}
          AND competition_id = ${competition.id}
        FOR UPDATE
      `;

      const lockedConflict = lockedConflicts[0];
      if (!lockedConflict) {
        throw new NotFoundException('Conflict declaration not found.');
      }

      if (lockedConflict.status !== JudgeConflictDeclarationStatus.PENDING_REVIEW) {
        throw new ConflictException(
          `Conflict declaration has already been resolved (status: ${lockedConflict.status}).`,
        );
      }

      const judgeRecord = await tx.competitionJudge.findUniqueOrThrow({
        where: { id: conflictMeta.judgeId },
        select: { userId: true, status: true },
      });

      if (dto.decision === JudgeConflictDeclarationStatus.CLEARED) {
        await this.assertNoAutomaticConflict(
          tx,
          context.submission,
          context.registration,
          context.team,
          judgeRecord.userId,
        );
      }

      const updatedConflict = await tx.judgeConflictDeclaration.update({
        where: { id: lockedConflict.id },
        data: {
          status: dto.decision,
          reviewedById: authUser.id,
          resolutionNote: dto.resolutionNote,
          reviewedAt: effectiveDate,
        },
        include: { judge: { select: { userId: true } } },
      });

      let finalAssignmentStatus = assignment.status;

      if (dto.decision === JudgeConflictDeclarationStatus.CONFIRMED_CONFLICT) {
        if (assignment.status !== SubmissionJudgeAssignmentStatus.RECUSED) {
          await tx.submissionJudgeAssignment.update({
            where: { id: assignment.id },
            data: {
              status: SubmissionJudgeAssignmentStatus.RECUSED,
            },
          });
          finalAssignmentStatus = SubmissionJudgeAssignmentStatus.RECUSED;
        }

        await tx.judgingAuditLog.create({
          data: {
            competitionId: competition.id,
            submissionId: context.submission.id,
            assignmentId: assignment.id,
            actorUserId: authUser.id,
            action: JudgingAuditAction.CONFLICT_CONFIRMED,
            reason: dto.resolutionNote,
            metadata: {
              conflictId: updatedConflict.id,
              competitionJudgeId: conflictMeta.judgeId,
              judgeUserId: judgeRecord.userId,
            },
          },
        });

        await tx.judgingAuditLog.create({
          data: {
            competitionId: competition.id,
            submissionId: context.submission.id,
            assignmentId: assignment.id,
            actorUserId: authUser.id,
            action: JudgingAuditAction.JUDGE_RECUSED,
            reason: dto.resolutionNote,
            metadata: {
              conflictId: updatedConflict.id,
              competitionJudgeId: conflictMeta.judgeId,
              judgeUserId: judgeRecord.userId,
              previousAssignmentStatus: assignment.status,
            },
          },
        });
      } else {
        await tx.judgingAuditLog.create({
          data: {
            competitionId: competition.id,
            submissionId: context.submission.id,
            assignmentId: assignment.id,
            actorUserId: authUser.id,
            action: JudgingAuditAction.CONFLICT_CLEARED,
            reason: dto.resolutionNote,
            metadata: {
              conflictId: updatedConflict.id,
              competitionJudgeId: conflictMeta.judgeId,
              judgeUserId: judgeRecord.userId,
            },
          },
        });
      }

      const accessRestored =
        dto.decision === JudgeConflictDeclarationStatus.CLEARED &&
        competition.status === CompetitionStatus.PUBLISHED &&
        context.submission.status === CompetitionSubmissionStatus.LOCKED &&
        judgeRecord.status === CompetitionJudgeStatus.ACTIVE &&
        ACTIVE_ASSIGNMENT_STATUSES.includes(finalAssignmentStatus) &&
        effectiveDate.getTime() >= competition.judgingStart.getTime() &&
        effectiveDate.getTime() < competition.judgingEnd.getTime();

      return {
        conflict: this.toConflictResponse(updatedConflict),
        assignmentStatus: finalAssignmentStatus,
        accessRestored,
      };
    });
  }

  async listAssignedSubmissions(
    authUser: SessionAuthenticatedUser,
    slug: string,
    referenceDate?: Date,
  ): Promise<JudgeAssignedSubmissionsListResponse> {
    const normalizedSlug = slug.trim().toLowerCase();
    const competition = await this.prisma.competition.findUnique({
      where: { slug: normalizedSlug },
      select: {
        id: true,
        slug: true,
        title: true,
        status: true,
        judgingStart: true,
        judgingEnd: true,
      },
    });

    if (!competition || competition.status !== CompetitionStatus.PUBLISHED) {
      throw new NotFoundException('Competition not found.');
    }

    const effectiveDate = referenceDate ?? new Date();
    if (effectiveDate.getTime() < competition.judgingStart.getTime()) {
      throw new ConflictException('Judging has not started yet.');
    }
    if (effectiveDate.getTime() >= competition.judgingEnd.getTime()) {
      throw new ConflictException('Judging window has closed.');
    }

    const judge = await this.prisma.competitionJudge.findUnique({
      where: {
        competitionId_userId: {
          competitionId: competition.id,
          userId: authUser.id,
        },
      },
      include: {
        user: {
          select: {
            status: true,
            emailVerified: true,
            role: true,
            userRoles: { select: { role: { select: { name: true } } } },
          },
        },
      },
    });

    const hasJudgeRole =
      judge?.user !== undefined &&
      judge.user !== null &&
      (judge.user.role === UserRole.JUDGE ||
        judge.user.userRoles.some((entry) => entry.role.name === UserRole.JUDGE));

    if (
      !judge ||
      judge.status !== CompetitionJudgeStatus.ACTIVE ||
      judge.user.status !== AccountStatus.ACTIVE ||
      !judge.user.emailVerified ||
      !hasJudgeRole
    ) {
      throw new ForbiddenException('You are not an active eligible judge for this competition.');
    }

    const [criteria, assignments] = await Promise.all([
      this.prisma.evaluationCriterion.findMany({
        where: { competitionId: competition.id, isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.submissionJudgeAssignment.findMany({
        where: {
          competitionId: competition.id,
          competitionJudgeId: judge.id,
          status: { in: [...ACTIVE_ASSIGNMENT_STATUSES] },
          submission: {
            status: CompetitionSubmissionStatus.LOCKED,
            lockedVersionId: { not: null },
            registration: {
              status: CompetitionRegistrationStatus.REGISTERED,
            },
          },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: {
          conflictDeclarations: {
            where: {
              status: {
                in: [
                  JudgeConflictDeclarationStatus.PENDING_REVIEW,
                  JudgeConflictDeclarationStatus.CONFIRMED_CONFLICT,
                ],
              },
            },
            select: { id: true },
          },
          submission: {
            select: {
              id: true,
              createdById: true,
              submittedById: true,
              registration: {
                select: {
                  registrationType: true,
                  userId: true,
                  teamId: true,
                  team: {
                    select: {
                      status: true,
                      leaderId: true,
                      members: {
                        where: {
                          userId: authUser.id,
                          status: {
                            in: [
                              CompetitionTeamMemberStatus.ACCEPTED,
                              CompetitionTeamMemberStatus.INVITED,
                            ],
                          },
                        },
                        select: { id: true },
                      },
                    },
                  },
                },
              },
              lockedVersion: {
                select: {
                  id: true,
                  versionNumber: true,
                  title: true,
                  summary: true,
                  description: true,
                  externalLinksJson: true,
                  submittedAt: true,
                  mediaAttachments: {
                    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
                    select: {
                      sortOrder: true,
                      mediaAsset: {
                        select: {
                          id: true,
                          resourceType: true,
                          category: true,
                          secureUrl: true,
                          thumbnailUrl: true,
                          mimeType: true,
                          width: true,
                          height: true,
                          durationSec: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          score: {
            include: {
              draftItems: {
                orderBy: [{ criterionId: 'asc' }],
              },
              revisions: {
                where: { status: 'FINALIZED' },
                take: 1,
                include: {
                  criterionScores: {
                    orderBy: [{ criterionId: 'asc' }],
                  },
                },
              },
            },
          },
        },
      }),
    ]);

    const eligibleSubmissions: JudgeAssignedSubmissionResponse[] = [];
    for (const assignment of assignments) {
      if (assignment.conflictDeclarations.length > 0) {
        continue;
      }
      const sub = assignment.submission;
      if (!sub.lockedVersion) {
        continue;
      }
      const reg = sub.registration;
      if (
        reg.registrationType === CompetitionRegistrationType.TEAM &&
        reg.team?.status !== CompetitionTeamStatus.REGISTERED
      ) {
        continue;
      }
      if (
        sub.createdById === authUser.id ||
        sub.submittedById === authUser.id ||
        reg.userId === authUser.id ||
        reg.team?.leaderId === authUser.id ||
        (reg.team?.members.length ?? 0) > 0
      ) {
        continue;
      }

      eligibleSubmissions.push(
        this.toAssignedSubmissionResponse(
          sub.id,
          assignment.id,
          assignment.status,
          sub.lockedVersion,
          assignment.score,
        ),
      );
    }

    return {
      competition: this.toJudgeCompetitionSummary(competition),
      criteria: criteria.map((item) => this.toJudgeCriterionResponse(item)),
      submissions: eligibleSubmissions,
    };
  }

  async getAssignedSubmission(
    authUser: SessionAuthenticatedUser,
    slug: string,
    rawSubmissionId: string,
    referenceDate?: Date,
  ): Promise<JudgeAssignedSubmissionDetailResponse> {
    const submissionId = this.validateId(rawSubmissionId, 'submission');

    return this.prisma.$transaction(async (tx) => {
      const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
        tx,
        slug,
      );
      const effectiveDate = referenceDate ?? new Date();
      const access = await this.assertJudgeCanAccessSubmission(
        tx,
        competition,
        submissionId,
        authUser.id,
        effectiveDate,
      );

      return this.buildAssignedSubmissionDetail(tx, competition, access.assignmentId);
    });
  }

  async upsertScoreDraft(
    authUser: SessionAuthenticatedUser,
    slug: string,
    rawSubmissionId: string,
    dto: UpsertScoreDraftDto,
    referenceDate?: Date,
  ): Promise<JudgeAssignedSubmissionDetailResponse> {
    const submissionId = this.validateId(rawSubmissionId, 'submission');

    const hasItems = dto.items !== undefined && dto.items.length > 0;
    const hasOverallComment = dto.overallComment !== undefined;
    if (!hasItems && !hasOverallComment) {
      throw new BadRequestException(
        'Score draft update must include at least one criterion score or an overallComment.',
      );
    }

    if (dto.items !== undefined) {
      const seen = new Set<string>();
      for (const item of dto.items) {
        if (seen.has(item.criterionId)) {
          throw new BadRequestException(`Duplicate criterionId: ${item.criterionId}.`);
        }
        seen.add(item.criterionId);
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
        tx,
        slug,
      );
      const effectiveDate = referenceDate ?? new Date();
      const access = await this.assertJudgeCanAccessSubmission(
        tx,
        competition,
        submissionId,
        authUser.id,
        effectiveDate,
      );

      const activeCriteria = await tx.evaluationCriterion.findMany({
        where: { competitionId: competition.id, isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
      const criteriaById = new Map(activeCriteria.map((c) => [c.id, c]));

      for (const item of dto.items ?? []) {
        const criterion = criteriaById.get(item.criterionId);
        if (!criterion) {
          throw new BadRequestException(
            `Criterion ${item.criterionId} is not an active criterion for this competition.`,
          );
        }
        if (
          !Number.isFinite(item.rawScore) ||
          item.rawScore < 0 ||
          item.rawScore > criterion.maxScore
        ) {
          throw new BadRequestException(
            `rawScore for criterion ${item.criterionId} must be between 0 and ${criterion.maxScore}.`,
          );
        }
      }

      const lockedScores = await tx.$queryRaw<Array<{ id: string; lockedVersionId: string }>>`
        SELECT id, locked_version_id AS "lockedVersionId"
        FROM submission_scores
        WHERE assignment_id = ${access.assignmentId}
        FOR UPDATE
      `;

      let scoreId: string;
      let isNewDraft = false;

      if (lockedScores[0]) {
        scoreId = lockedScores[0].id;
        const finalizedRevision = await tx.submissionScoreRevision.findFirst({
          where: { submissionScoreId: scoreId },
          select: { id: true },
        });
        if (finalizedRevision) {
          throw new ConflictException('Finalized score cannot be modified.');
        }

        if (dto.overallComment !== undefined) {
          await tx.submissionScore.update({
            where: { id: scoreId },
            data: { draftOverallComment: dto.overallComment },
          });
        }
      } else {
        isNewDraft = true;
        const createdScore = await tx.submissionScore.create({
          data: {
            competitionId: competition.id,
            submissionId: access.submissionId,
            lockedVersionId: access.lockedVersionId,
            assignmentId: access.assignmentId,
            judgeId: access.competitionJudgeId,
            draftOverallComment: dto.overallComment ?? null,
          },
          select: { id: true },
        });
        scoreId = createdScore.id;
      }

      const sortedItems = [...(dto.items ?? [])].sort((a, b) =>
        a.criterionId.localeCompare(b.criterionId),
      );
      for (const item of sortedItems) {
        await tx.submissionScoreDraftItem.upsert({
          where: {
            submissionScoreId_criterionId: {
              submissionScoreId: scoreId,
              criterionId: item.criterionId,
            },
          },
          create: {
            submissionScoreId: scoreId,
            competitionId: competition.id,
            criterionId: item.criterionId,
            rawScore: item.rawScore.toFixed(2),
            comment: item.comment ?? null,
          },
          update: {
            rawScore: item.rawScore.toFixed(2),
            ...(item.comment !== undefined ? { comment: item.comment } : {}),
          },
        });
      }

      if (access.assignmentStatus === SubmissionJudgeAssignmentStatus.ASSIGNED) {
        await tx.submissionJudgeAssignment.update({
          where: { id: access.assignmentId },
          data: { status: SubmissionJudgeAssignmentStatus.IN_PROGRESS },
        });
      }

      await tx.judgingAuditLog.create({
        data: {
          competitionId: competition.id,
          submissionId: access.submissionId,
          assignmentId: access.assignmentId,
          submissionScoreId: scoreId,
          actorUserId: authUser.id,
          action: isNewDraft
            ? JudgingAuditAction.SCORE_DRAFT_CREATED
            : JudgingAuditAction.SCORE_DRAFT_UPDATED,
          metadata: {
            lockedVersionId: access.lockedVersionId,
            updatedCriterionIds: sortedItems.map((i) => i.criterionId),
            criterionCount: sortedItems.length,
            hasOverallComment: dto.overallComment !== undefined,
          },
        },
      });

      return this.buildAssignedSubmissionDetail(tx, competition, access.assignmentId);
    });
  }

  async finalizeScore(
    authUser: SessionAuthenticatedUser,
    slug: string,
    rawSubmissionId: string,
    referenceDate?: Date,
  ): Promise<JudgeFinalizeScoreResponse> {
    const submissionId = this.validateId(rawSubmissionId, 'submission');

    return this.prisma.$transaction(async (tx) => {
      const competition = await this.eligibilityService.lockPublishedCompetitionBySlugForUpdate(
        tx,
        slug,
      );
      const effectiveDate = referenceDate ?? new Date();
      const access = await this.assertJudgeCanAccessSubmission(
        tx,
        competition,
        submissionId,
        authUser.id,
        effectiveDate,
      );

      const lockedScores = await tx.$queryRaw<
        Array<{
          id: string;
          lockedVersionId: string;
          draftOverallComment: string | null;
        }>
      >`
        SELECT
          id,
          locked_version_id AS "lockedVersionId",
          draft_overall_comment AS "draftOverallComment"
        FROM submission_scores
        WHERE assignment_id = ${access.assignmentId}
        FOR UPDATE
      `;

      const lockedScore = lockedScores[0];
      if (!lockedScore) {
        throw new ConflictException('Score draft not found; save a draft before finalizing.');
      }

      if (lockedScore.lockedVersionId !== access.lockedVersionId) {
        throw new ConflictException('Score draft does not match the locked submission version.');
      }

      const existingRevision = await tx.submissionScoreRevision.findFirst({
        where: { submissionScoreId: lockedScore.id },
        select: { id: true },
      });

      if (existingRevision) {
        throw new ConflictException('Score has already been finalized.');
      }

      if (
        lockedScore.draftOverallComment !== null &&
        lockedScore.draftOverallComment.length > 2000
      ) {
        throw new BadRequestException('Overall comment must not exceed 2000 characters.');
      }

      const draftItems = await tx.$queryRaw<
        Array<{
          id: string;
          criterionId: string;
          rawScore: string;
          comment: string | null;
        }>
      >`
        SELECT
          id,
          criterion_id AS "criterionId",
          raw_score::text AS "rawScore",
          comment
        FROM submission_score_draft_items
        WHERE submission_score_id = ${lockedScore.id}
        ORDER BY criterion_id ASC
        FOR UPDATE
      `;

      const activeCriteria = await tx.evaluationCriterion.findMany({
        where: { competitionId: competition.id, isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });

      const activeWeightSum = activeCriteria.reduce((sum, c) => sum + c.weightBps, 0);
      if (activeCriteria.length === 0 || activeWeightSum !== 10000) {
        throw new ConflictException(
          'Competition evaluation rubric must have active criteria totaling 10000 basis points.',
        );
      }

      const criteriaById = new Map(activeCriteria.map((c) => [c.id, c]));
      const draftByCriterionId = new Map<
        string,
        { id: string; criterionId: string; rawScore: string; comment: string | null }
      >();

      for (const item of draftItems) {
        const criterion = criteriaById.get(item.criterionId);
        if (!criterion) {
          throw new BadRequestException(
            `Draft contains inactive or invalid criterion ${item.criterionId}.`,
          );
        }
        const numericScore = Number(item.rawScore);
        if (
          !Number.isFinite(numericScore) ||
          numericScore < 0 ||
          numericScore > criterion.maxScore
        ) {
          throw new BadRequestException(
            `Draft rawScore for criterion ${item.criterionId} must be between 0 and ${criterion.maxScore}.`,
          );
        }
        draftByCriterionId.set(item.criterionId, item);
      }

      const missingCriteria = activeCriteria.filter((c) => !draftByCriterionId.has(c.id));
      if (missingCriteria.length > 0) {
        throw new BadRequestException(
          `All active evaluation criteria must be scored before finalizing (missing: ${missingCriteria.map((c) => c.name).join(', ')}).`,
        );
      }

      const weightedRows = await tx.$queryRaw<Array<{ weightedScore: string }>>`
        SELECT ROUND(
          SUM((d.raw_score::numeric * c.weight_bps::numeric) / (c.max_score::numeric * 100::numeric)),
          4
        )::text AS "weightedScore"
        FROM submission_score_draft_items d
        INNER JOIN evaluation_criteria c
          ON c.id = d.criterion_id
         AND c.competition_id = d.competition_id
        WHERE d.submission_score_id = ${lockedScore.id}
          AND c.is_active = true
      `;

      const weightedScore = weightedRows[0]?.weightedScore;
      if (!weightedScore) {
        throw new ConflictException('Failed to calculate weighted score.');
      }

      const createdRevision = await tx.submissionScoreRevision.create({
        data: {
          submissionScoreId: lockedScore.id,
          competitionId: competition.id,
          revisionNumber: 1,
          revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
          status: SubmissionScoreRevisionStatus.FINALIZED,
          previousRevisionId: null,
          weightedScore,
          overallComment: lockedScore.draftOverallComment,
          createdById: authUser.id,
        },
      });

      await tx.submissionCriterionScore.createMany({
        data: activeCriteria.map((criterion) => {
          const item = draftByCriterionId.get(criterion.id)!;
          return {
            revisionId: createdRevision.id,
            competitionId: competition.id,
            criterionId: criterion.id,
            criterionName: criterion.name,
            criterionMaxScore: criterion.maxScore,
            criterionWeightBps: criterion.weightBps,
            rawScore: item.rawScore,
            comment: item.comment,
          };
        }),
      });

      await tx.submissionJudgeAssignment.update({
        where: { id: access.assignmentId },
        data: { status: SubmissionJudgeAssignmentStatus.COMPLETED },
      });

      await tx.judgingAuditLog.create({
        data: {
          competitionId: competition.id,
          submissionId: access.submissionId,
          assignmentId: access.assignmentId,
          submissionScoreId: lockedScore.id,
          actorUserId: authUser.id,
          action: JudgingAuditAction.SCORE_FINALIZED,
          metadata: {
            revisionId: createdRevision.id,
            revisionNumber: createdRevision.revisionNumber,
            lockedVersionId: access.lockedVersionId,
            weightedScore: createdRevision.weightedScore.toString(),
            criterionCount: activeCriteria.length,
          },
        },
      });

      const detail = await this.buildAssignedSubmissionDetail(tx, competition, access.assignmentId);
      return {
        ...detail,
        finalizedRevision: {
          id: createdRevision.id,
          submissionScoreId: createdRevision.submissionScoreId,
          revisionNumber: createdRevision.revisionNumber,
          revisionType: createdRevision.revisionType,
          status: createdRevision.status,
          weightedScore: createdRevision.weightedScore.toFixed(4),
          overallComment: createdRevision.overallComment,
          createdAt: createdRevision.createdAt.toISOString(),
        },
      };
    });
  }

  /**
   * Atomically creates a new FINALIZED ADMIN_CORRECTION revision for an eligible
   * COMPLETED submission score, preserving historical criterion snapshots and
   * enforcing competition ownership, COI, and optimistic revision locking.
   */
  async correctSubmissionScore(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    rawSubmissionId: string,
    rawSubmissionScoreId: string,
    dto: CorrectSubmissionScoreDto,
    referenceDate?: Date,
  ): Promise<CorrectSubmissionScoreResponseContract> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');
    const submissionId = this.validateId(rawSubmissionId, 'submission');
    const submissionScoreId = this.validateId(rawSubmissionScoreId, 'submission score');

    return this.prisma.$transaction(async (tx) => {
      // 1. Lock Competition and verify management authorization & lifecycle
      const competition = await this.lockCompetitionAndAuthorizeAdmin(tx, authUser, competitionId);
      const effectiveDate = referenceDate ?? new Date();

      if (competition.status !== CompetitionStatus.PUBLISHED) {
        throw new ConflictException(
          `Score corrections are only permitted for PUBLISHED competitions (current status: ${competition.status}).`,
        );
      }

      if (effectiveDate < competition.judgingStart) {
        throw new ConflictException('Score corrections are not permitted before judgingStart.');
      }

      // 2. Lock Team -> Registration -> Submission in canonical order
      const hierarchy = await this.lockSubmissionHierarchy(tx, competition.id, submissionId);

      if (
        hierarchy.submission.status !== CompetitionSubmissionStatus.LOCKED ||
        !hierarchy.submission.lockedVersionId
      ) {
        throw new ConflictException('Score corrections require a LOCKED submission.');
      }

      if (hierarchy.registration.status !== CompetitionRegistrationStatus.REGISTERED) {
        throw new ConflictException(
          'Score corrections are only permitted for REGISTERED submissions.',
        );
      }

      // 3. Enforce personal COI / self-judging rules for the acting admin (no SUPER_ADMIN bypass)
      await this.assertNoAutomaticConflict(
        tx,
        hierarchy.submission,
        hierarchy.registration,
        hierarchy.team,
        authUser.id,
      );

      // 4. Resolve score metadata, then lock CompetitionJudge -> Assignment -> Conflict -> Score -> Revision
      const scoreMeta = await tx.submissionScore.findUnique({
        where: { id: submissionScoreId },
        select: {
          id: true,
          competitionId: true,
          submissionId: true,
          assignmentId: true,
          judgeId: true,
        },
      });

      if (
        !scoreMeta ||
        scoreMeta.competitionId !== competition.id ||
        scoreMeta.submissionId !== submissionId
      ) {
        throw new NotFoundException('Submission score not found for this submission.');
      }

      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM competition_judges
        WHERE id = ${scoreMeta.judgeId}
          AND competition_id = ${competition.id}
        FOR UPDATE
      `;

      const assignments = await tx.$queryRaw<
        Array<{ id: string; status: SubmissionJudgeAssignmentStatus }>
      >`
        SELECT id, status
        FROM submission_judge_assignments
        WHERE id = ${scoreMeta.assignmentId}
          AND competition_id = ${competition.id}
          AND submission_id = ${submissionId}
        FOR UPDATE
      `;
      const assignment = assignments[0];
      if (!assignment) {
        throw new NotFoundException('Submission judge assignment not found.');
      }
      if (assignment.status !== SubmissionJudgeAssignmentStatus.COMPLETED) {
        throw new ConflictException(
          `Only COMPLETED judge assignments are eligible for score correction (current status: ${assignment.status}).`,
        );
      }

      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM judge_conflict_declarations
        WHERE competition_id = ${competition.id}
          AND submission_id = ${submissionId}
          AND judge_id = ${scoreMeta.judgeId}
        ORDER BY id ASC
        FOR UPDATE
      `;

      const lockedScores = await tx.$queryRaw<Array<{ id: string; lockedVersionId: string }>>`
        SELECT id, locked_version_id AS "lockedVersionId"
        FROM submission_scores
        WHERE id = ${scoreMeta.id}
          AND competition_id = ${competition.id}
        FOR UPDATE
      `;
      const lockedScore = lockedScores[0];
      if (!lockedScore) {
        throw new NotFoundException('Submission score not found.');
      }
      if (lockedScore.lockedVersionId !== hierarchy.submission.lockedVersionId) {
        throw new ConflictException(
          'Submission score does not match the locked submission version.',
        );
      }

      const lockedRevisions = await tx.$queryRaw<
        Array<{
          id: string;
          revisionNumber: number;
          revisionType: SubmissionScoreRevisionType;
          status: SubmissionScoreRevisionStatus;
          previousRevisionId: string | null;
          weightedScore: string;
          overallComment: string | null;
          correctionReason: string | null;
          createdById: string | null;
          createdAt: Date;
        }>
      >`
        SELECT
          id,
          revision_number AS "revisionNumber",
          revision_type AS "revisionType",
          status,
          previous_revision_id AS "previousRevisionId",
          weighted_score::text AS "weightedScore",
          overall_comment AS "overallComment",
          correction_reason AS "correctionReason",
          created_by_id AS "createdById",
          created_at AS "createdAt"
        FROM submission_score_revisions
        WHERE submission_score_id = ${lockedScore.id}
          AND competition_id = ${competition.id}
          AND status = 'FINALIZED'
        FOR UPDATE
      `;
      const currentRevision = lockedRevisions[0];
      if (!currentRevision) {
        throw new ConflictException('No finalized score revision exists to correct.');
      }

      if (dto.expectedRevisionNumber !== currentRevision.revisionNumber) {
        throw new ConflictException(
          `Score revision conflict: expected revision ${dto.expectedRevisionNumber}, but current revision is ${currentRevision.revisionNumber}.`,
        );
      }

      // 5. Load complete historical criterion snapshot from the current finalized revision
      const prevCriterionScores = await tx.submissionCriterionScore.findMany({
        where: {
          revisionId: currentRevision.id,
          competitionId: competition.id,
        },
        orderBy: [{ criterionId: 'asc' }],
      });

      if (prevCriterionScores.length === 0) {
        throw new ConflictException('Current finalized revision has no criterion scores.');
      }

      const prevByCriterionId = new Map(prevCriterionScores.map((row) => [row.criterionId, row]));
      const requestedByCriterionId = new Map<
        string,
        { rawScore: string; comment?: string | null }
      >();

      for (const item of dto.items ?? []) {
        const prevItem = prevByCriterionId.get(item.criterionId);
        if (!prevItem) {
          throw new BadRequestException(
            `Criterion ${item.criterionId} is not present in the current finalized revision.`,
          );
        }
        const scaledRaw = this.decimalStringToScaledInt(item.rawScore);
        if (scaledRaw < 0 || scaledRaw > prevItem.criterionMaxScore * 100) {
          throw new BadRequestException(
            `rawScore for criterion ${item.criterionId} must be between 0 and ${prevItem.criterionMaxScore}.`,
          );
        }
        requestedByCriterionId.set(item.criterionId, {
          rawScore: item.rawScore,
          comment: item.comment,
        });
      }

      // 6. Merge partial changes into full historical snapshot and detect no-ops
      const changedCriterionIds: string[] = [];
      const mergedItems = prevCriterionScores.map((prevItem) => {
        const prevRaw = prevItem.rawScore.toFixed(2);
        const requested = requestedByCriterionId.get(prevItem.criterionId);
        const nextRaw = requested ? requested.rawScore : prevRaw;
        const nextComment =
          requested && requested.comment !== undefined ? requested.comment : prevItem.comment;

        if (nextRaw !== prevRaw || nextComment !== prevItem.comment) {
          changedCriterionIds.push(prevItem.criterionId);
        }

        return {
          criterionId: prevItem.criterionId,
          criterionName: prevItem.criterionName,
          criterionMaxScore: prevItem.criterionMaxScore,
          criterionWeightBps: prevItem.criterionWeightBps,
          rawScore: nextRaw,
          comment: nextComment,
        };
      });

      const nextOverallComment =
        dto.overallComment === undefined ? currentRevision.overallComment : dto.overallComment;
      const overallCommentChanged = nextOverallComment !== currentRevision.overallComment;

      if (changedCriterionIds.length === 0 && !overallCommentChanged) {
        throw new BadRequestException(
          'Correction must change at least one criterion score, criterion comment, or overall comment.',
        );
      }

      // 7. Recalculate weighted total using PostgreSQL NUMERIC arithmetic (ROUND to 4 dp)
      const weightedPayload = JSON.stringify(
        mergedItems.map((item) => ({
          raw_score: item.rawScore,
          criterion_max_score: item.criterionMaxScore,
          criterion_weight_bps: item.criterionWeightBps,
        })),
      );
      const weightedRows = await tx.$queryRaw<Array<{ weightedScore: string }>>`
        SELECT ROUND(
          SUM((x.raw_score * x.criterion_weight_bps::numeric) / (x.criterion_max_score::numeric * 100::numeric)),
          4
        )::text AS "weightedScore"
        FROM jsonb_to_recordset(${weightedPayload}::jsonb) AS x(
          raw_score numeric,
          criterion_max_score integer,
          criterion_weight_bps integer
        )
      `;
      const weightedScore = weightedRows[0]?.weightedScore;
      if (!weightedScore) {
        throw new ConflictException('Failed to calculate corrected weighted score.');
      }

      // 8. Supersede previous revision, insert new FINALIZED ADMIN_CORRECTION revision + full snapshot
      const supersededRevision = await tx.submissionScoreRevision.update({
        where: { id: currentRevision.id },
        data: { status: SubmissionScoreRevisionStatus.SUPERSEDED },
      });

      const newRevision = await tx.submissionScoreRevision.create({
        data: {
          submissionScoreId: lockedScore.id,
          competitionId: competition.id,
          revisionNumber: currentRevision.revisionNumber + 1,
          revisionType: SubmissionScoreRevisionType.ADMIN_CORRECTION,
          status: SubmissionScoreRevisionStatus.FINALIZED,
          previousRevisionId: currentRevision.id,
          weightedScore,
          overallComment: nextOverallComment,
          correctionReason: dto.reason,
          createdById: authUser.id,
        },
      });

      await tx.submissionCriterionScore.createMany({
        data: mergedItems.map((item) => ({
          revisionId: newRevision.id,
          competitionId: competition.id,
          criterionId: item.criterionId,
          criterionName: item.criterionName,
          criterionMaxScore: item.criterionMaxScore,
          criterionWeightBps: item.criterionWeightBps,
          rawScore: item.rawScore,
          comment: item.comment,
        })),
      });

      const insertedCriterionScores = await tx.submissionCriterionScore.findMany({
        where: { revisionId: newRevision.id, competitionId: competition.id },
        orderBy: [{ criterionId: 'asc' }],
      });

      // 9. Write correction audit log atomically
      await tx.judgingAuditLog.create({
        data: {
          competitionId: competition.id,
          submissionId,
          assignmentId: scoreMeta.assignmentId,
          submissionScoreId: lockedScore.id,
          actorUserId: authUser.id,
          action: JudgingAuditAction.SCORE_CORRECTED,
          reason: dto.reason,
          metadata: {
            previousRevisionId: currentRevision.id,
            previousRevisionNumber: currentRevision.revisionNumber,
            newRevisionId: newRevision.id,
            newRevisionNumber: newRevision.revisionNumber,
            previousWeightedScore: currentRevision.weightedScore,
            newWeightedScore: newRevision.weightedScore.toFixed(4),
            changedCriterionIds,
            overallCommentChanged,
          },
        },
      });

      return {
        competitionId: competition.id,
        submissionId,
        submissionScoreId: lockedScore.id,
        previousRevision: {
          id: supersededRevision.id,
          revisionNumber: supersededRevision.revisionNumber,
          revisionType: supersededRevision.revisionType,
          status: supersededRevision.status,
          previousRevisionId: supersededRevision.previousRevisionId,
          weightedScore: supersededRevision.weightedScore.toFixed(4),
          overallComment: supersededRevision.overallComment,
          correctionReason: supersededRevision.correctionReason,
          createdById: supersededRevision.createdById,
          createdAt: supersededRevision.createdAt.toISOString(),
        },
        currentRevision: {
          id: newRevision.id,
          revisionNumber: newRevision.revisionNumber,
          revisionType: newRevision.revisionType,
          status: newRevision.status,
          previousRevisionId: newRevision.previousRevisionId,
          weightedScore: newRevision.weightedScore.toFixed(4),
          overallComment: newRevision.overallComment,
          correctionReason: newRevision.correctionReason,
          createdById: newRevision.createdById,
          createdAt: newRevision.createdAt.toISOString(),
        },
        criterionScores: insertedCriterionScores.map((row) => ({
          id: row.id,
          criterionId: row.criterionId,
          criterionName: row.criterionName,
          criterionMaxScore: row.criterionMaxScore,
          criterionWeightBps: row.criterionWeightBps,
          rawScore: row.rawScore.toFixed(2),
          comment: row.comment,
        })),
      };
    });
  }

  private decimalStringToScaledInt(rawDecimal: string): number {
    const [intPart = '0', fracPart = '00'] = rawDecimal.split('.');
    return Number.parseInt(intPart, 10) * 100 + Number.parseInt(fracPart.padEnd(2, '0'), 10);
  }

  /**
   * Authorizes a judge's live access to a locked submission inside a transaction
   * following the canonical lock order. Used by conflict and scoring workflows.
   */
  async assertJudgeCanAccessSubmission(
    tx: Prisma.TransactionClient,
    competition: {
      id: string;
      status: CompetitionStatus;
      judgingStart: Date;
      judgingEnd: Date;
    },
    submissionId: string,
    judgeUserId: string,
    effectiveDate: Date,
  ): Promise<{
    submissionId: string;
    lockedVersionId: string;
    competitionJudgeId: string;
    assignmentId: string;
    assignmentStatus: SubmissionJudgeAssignmentStatus;
  }> {
    if (competition.status !== CompetitionStatus.PUBLISHED) {
      throw new ConflictException('Competition is not published.');
    }

    if (effectiveDate.getTime() < competition.judgingStart.getTime()) {
      throw new ConflictException('Judging has not started yet.');
    }

    if (effectiveDate.getTime() >= competition.judgingEnd.getTime()) {
      throw new ConflictException('Judging window has closed.');
    }

    const context = await this.lockSubmissionHierarchy(tx, competition.id, submissionId);

    if (
      context.submission.status !== CompetitionSubmissionStatus.LOCKED ||
      !context.submission.lockedVersionId
    ) {
      throw new ConflictException('Submission is not locked for judging.');
    }

    if (context.registration.status !== CompetitionRegistrationStatus.REGISTERED) {
      throw new ConflictException('Registration is not eligible for judging.');
    }

    if (
      context.registration.registrationType === CompetitionRegistrationType.TEAM &&
      context.team?.status !== CompetitionTeamStatus.REGISTERED
    ) {
      throw new ConflictException('Team is not eligible for judging.');
    }

    const judge = await this.lockActiveEligibleJudge(tx, competition.id, judgeUserId);

    const lockedAssignments = await tx.$queryRaw<
      Array<{ id: string; status: SubmissionJudgeAssignmentStatus }>
    >`
      SELECT id, status
      FROM submission_judge_assignments
      WHERE competition_id = ${competition.id}
        AND submission_id = ${context.submission.id}
        AND competition_judge_id = ${judge.id}
      FOR UPDATE
    `;

    const assignment = lockedAssignments[0];
    if (!assignment || !ACTIVE_ASSIGNMENT_STATUSES.includes(assignment.status)) {
      throw new ForbiddenException('You are not actively assigned to judge this submission.');
    }

    await this.assertNoConfirmedOrPendingConflict(
      tx,
      competition.id,
      context.submission.id,
      judge.id,
    );

    await this.assertNoAutomaticConflict(
      tx,
      context.submission,
      context.registration,
      context.team,
      judgeUserId,
    );

    return {
      submissionId: context.submission.id,
      lockedVersionId: context.submission.lockedVersionId,
      competitionJudgeId: judge.id,
      assignmentId: assignment.id,
      assignmentStatus: assignment.status,
    };
  }

  private validateId(rawId: string, label: string): string {
    const trimmed = rawId.trim();
    if (!ID_FORMAT_REGEX.test(trimmed)) {
      throw new BadRequestException(`Invalid ${label} identifier.`);
    }
    return trimmed;
  }

  private async lockCompetitionAndAuthorizeAdmin(
    tx: Prisma.TransactionClient,
    authUser: SessionAuthenticatedUser,
    competitionId: string,
  ): Promise<{
    id: string;
    status: CompetitionStatus;
    createdById: string;
    judgingStart: Date;
    judgingEnd: Date;
  }> {
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        status: CompetitionStatus;
        createdById: string;
        judgingStart: Date;
        judgingEnd: Date;
      }>
    >`
      SELECT
        id,
        status,
        created_by_id AS "createdById",
        judging_start AS "judgingStart",
        judging_end AS "judgingEnd"
      FROM competitions
      WHERE id = ${competitionId}
      FOR UPDATE
    `;

    const competition = locked[0];
    if (!competition) {
      throw new NotFoundException('Competition not found.');
    }

    this.assertCanManageCompetition(authUser, competition.createdById);
    return competition;
  }

  private assertCanManageCompetition(
    authUser: SessionAuthenticatedUser,
    competitionCreatedById: string,
  ): void {
    const hasManageAll = authUser.permissions.includes('competition:manage_all');
    if (!hasManageAll && competitionCreatedById !== authUser.id) {
      throw new ForbiddenException(
        'You do not have permission to manage judging for this competition.',
      );
    }
  }

  private async lockSubmissionHierarchy(
    tx: Prisma.TransactionClient,
    competitionId: string,
    submissionId: string,
  ): Promise<{
    team: { id: string; status: CompetitionTeamStatus; leaderId: string } | null;
    registration: {
      id: string;
      registrationType: CompetitionRegistrationType;
      userId: string | null;
      teamId: string | null;
      status: CompetitionRegistrationStatus;
    };
    submission: {
      id: string;
      status: CompetitionSubmissionStatus;
      lockedVersionId: string | null;
      createdById: string;
      submittedById: string | null;
    };
  }> {
    const subMeta = await tx.competitionSubmission.findUnique({
      where: { id: submissionId },
      select: { id: true, competitionId: true, registrationId: true },
    });

    if (!subMeta || subMeta.competitionId !== competitionId) {
      throw new NotFoundException('Submission not found for this competition.');
    }

    const regMeta = await tx.competitionRegistration.findUnique({
      where: { id: subMeta.registrationId },
      select: { id: true, competitionId: true, registrationType: true, teamId: true },
    });

    if (!regMeta || regMeta.competitionId !== competitionId) {
      throw new NotFoundException('Competition registration not found.');
    }

    let lockedTeam: { id: string; status: CompetitionTeamStatus; leaderId: string } | null = null;
    if (regMeta.registrationType === CompetitionRegistrationType.TEAM && regMeta.teamId) {
      const teams = await tx.$queryRaw<
        Array<{ id: string; status: CompetitionTeamStatus; leaderId: string }>
      >`
        SELECT id, status, leader_id AS "leaderId"
        FROM competition_teams
        WHERE id = ${regMeta.teamId}
          AND competition_id = ${competitionId}
        FOR UPDATE
      `;
      lockedTeam = teams[0] ?? null;
      if (!lockedTeam) {
        throw new NotFoundException('Competition team not found.');
      }
    }

    const registrations = await tx.$queryRaw<
      Array<{
        id: string;
        registrationType: CompetitionRegistrationType;
        userId: string | null;
        teamId: string | null;
        status: CompetitionRegistrationStatus;
      }>
    >`
      SELECT
        id,
        registration_type AS "registrationType",
        user_id AS "userId",
        team_id AS "teamId",
        status
      FROM competition_registrations
      WHERE id = ${regMeta.id}
        AND competition_id = ${competitionId}
      FOR UPDATE
    `;

    const lockedRegistration = registrations[0];
    if (!lockedRegistration) {
      throw new NotFoundException('Competition registration not found.');
    }

    const submissions = await tx.$queryRaw<
      Array<{
        id: string;
        status: CompetitionSubmissionStatus;
        lockedVersionId: string | null;
        createdById: string;
        submittedById: string | null;
      }>
    >`
      SELECT
        id,
        status,
        locked_version_id AS "lockedVersionId",
        created_by_id AS "createdById",
        submitted_by_id AS "submittedById"
      FROM competition_submissions
      WHERE id = ${subMeta.id}
        AND competition_id = ${competitionId}
      FOR UPDATE
    `;

    const lockedSubmission = submissions[0];
    if (!lockedSubmission) {
      throw new NotFoundException('Submission not found.');
    }

    return {
      team: lockedTeam,
      registration: lockedRegistration,
      submission: lockedSubmission,
    };
  }

  private async lockActiveEligibleJudge(
    tx: Prisma.TransactionClient,
    competitionId: string,
    judgeUserId: string,
  ): Promise<{ id: string; userId: string }> {
    const judges = await tx.$queryRaw<
      Array<{ id: string; userId: string; status: CompetitionJudgeStatus }>
    >`
      SELECT id, user_id AS "userId", status
      FROM competition_judges
      WHERE competition_id = ${competitionId}
        AND user_id = ${judgeUserId}
      FOR UPDATE
    `;

    const judge = judges[0];
    if (!judge) {
      throw new ForbiddenException('User is not in the judge pool for this competition.');
    }

    if (judge.status !== CompetitionJudgeStatus.ACTIVE) {
      throw new ForbiddenException('Judge is no longer active in this competition.');
    }

    const user = await tx.user.findUnique({
      where: { id: judge.userId },
      select: {
        status: true,
        emailVerified: true,
        role: true,
        userRoles: { select: { role: { select: { name: true } } } },
      },
    });

    const hasJudgeRole =
      user !== null &&
      (user.role === UserRole.JUDGE ||
        user.userRoles.some((entry) => entry.role.name === UserRole.JUDGE));

    if (!user || user.status !== AccountStatus.ACTIVE || !user.emailVerified || !hasJudgeRole) {
      throw new ForbiddenException('Judge account is not eligible for judging.');
    }

    return { id: judge.id, userId: judge.userId };
  }

  private async assertNoAutomaticConflict(
    tx: Prisma.TransactionClient | PrismaService,
    submission: { createdById: string; submittedById: string | null },
    registration: {
      registrationType: CompetitionRegistrationType;
      userId: string | null;
      teamId: string | null;
    },
    team: { id: string; leaderId: string } | null,
    judgeUserId: string,
  ): Promise<void> {
    if (submission.createdById === judgeUserId || submission.submittedById === judgeUserId) {
      throw new ConflictException(
        'Conflict of interest: judge created or submitted this competition entry.',
      );
    }

    if (registration.userId === judgeUserId) {
      throw new ConflictException(
        'Conflict of interest: judge is the individual participant for this submission.',
      );
    }

    if (registration.registrationType === CompetitionRegistrationType.TEAM && team) {
      if (team.leaderId === judgeUserId) {
        throw new ConflictException(
          'Conflict of interest: judge is the team leader for this submission.',
        );
      }

      const teamMembership = await tx.competitionTeamMember.findFirst({
        where: {
          teamId: team.id,
          userId: judgeUserId,
          status: {
            in: [CompetitionTeamMemberStatus.ACCEPTED, CompetitionTeamMemberStatus.INVITED],
          },
        },
        select: { id: true, status: true },
      });

      if (teamMembership) {
        throw new ConflictException(
          'Conflict of interest: judge is an accepted or invited member of the participating team.',
        );
      }
    }
  }

  private async assertNoConfirmedOrPendingConflict(
    tx: Prisma.TransactionClient,
    competitionId: string,
    submissionId: string,
    competitionJudgeId: string,
  ): Promise<void> {
    const blockingConflict = await tx.judgeConflictDeclaration.findFirst({
      where: {
        competitionId,
        submissionId,
        judgeId: competitionJudgeId,
        status: {
          in: [
            JudgeConflictDeclarationStatus.PENDING_REVIEW,
            JudgeConflictDeclarationStatus.CONFIRMED_CONFLICT,
          ],
        },
      },
      select: { id: true, status: true },
    });

    if (blockingConflict) {
      throw new ForbiddenException(
        `Judging access blocked due to conflict declaration (${blockingConflict.status}).`,
      );
    }
  }

  private toJudgeResponse(judge: {
    id: string;
    competitionId: string;
    userId: string;
    status: CompetitionJudgeStatus;
    assignedById: string | null;
    removedAt: Date | null;
    removedById: string | null;
    removedReason: string | null;
    createdAt: Date;
    updatedAt: Date;
    user: { fullName: string; email: string };
  }): CompetitionJudgeResponse {
    return {
      id: judge.id,
      competitionId: judge.competitionId,
      userId: judge.userId,
      fullName: judge.user.fullName,
      email: judge.user.email,
      status: judge.status,
      assignedById: judge.assignedById,
      removedAt: judge.removedAt ? judge.removedAt.toISOString() : null,
      removedById: judge.removedById,
      removedReason: judge.removedReason,
      createdAt: judge.createdAt.toISOString(),
      updatedAt: judge.updatedAt.toISOString(),
    };
  }

  private toAssignmentResponse(assignment: {
    id: string;
    competitionId: string;
    submissionId: string;
    competitionJudgeId: string;
    status: SubmissionJudgeAssignmentStatus;
    assignedById: string | null;
    removedAt: Date | null;
    removedById: string | null;
    removedReason: string | null;
    createdAt: Date;
    updatedAt: Date;
    competitionJudge: { userId: string };
  }): SubmissionJudgeAssignmentResponse {
    return {
      id: assignment.id,
      competitionId: assignment.competitionId,
      submissionId: assignment.submissionId,
      competitionJudgeId: assignment.competitionJudgeId,
      judgeUserId: assignment.competitionJudge.userId,
      status: assignment.status,
      assignedById: assignment.assignedById,
      removedAt: assignment.removedAt ? assignment.removedAt.toISOString() : null,
      removedById: assignment.removedById,
      removedReason: assignment.removedReason,
      createdAt: assignment.createdAt.toISOString(),
      updatedAt: assignment.updatedAt.toISOString(),
    };
  }

  private toConflictResponse(conflict: {
    id: string;
    competitionId: string;
    submissionId: string;
    assignmentId: string;
    judgeId: string;
    reason: string;
    status: JudgeConflictDeclarationStatus;
    reviewedById: string | null;
    resolutionNote: string | null;
    reviewedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    judge: { userId: string };
  }): JudgeConflictDeclarationResponse {
    return {
      id: conflict.id,
      competitionId: conflict.competitionId,
      submissionId: conflict.submissionId,
      assignmentId: conflict.assignmentId,
      judgeId: conflict.judgeId,
      judgeUserId: conflict.judge.userId,
      reason: conflict.reason,
      status: conflict.status,
      reviewedById: conflict.reviewedById,
      resolutionNote: conflict.resolutionNote,
      reviewedAt: conflict.reviewedAt ? conflict.reviewedAt.toISOString() : null,
      createdAt: conflict.createdAt.toISOString(),
      updatedAt: conflict.updatedAt.toISOString(),
    };
  }

  private async buildAssignedSubmissionDetail(
    tx: Prisma.TransactionClient,
    competition: {
      id: string;
      slug: string;
      title: string;
      judgingStart: Date;
      judgingEnd: Date;
    },
    assignmentId: string,
  ): Promise<JudgeAssignedSubmissionDetailResponse> {
    const [criteria, assignment] = await Promise.all([
      tx.evaluationCriterion.findMany({
        where: { competitionId: competition.id, isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
      tx.submissionJudgeAssignment.findUniqueOrThrow({
        where: { id: assignmentId },
        include: {
          submission: {
            select: {
              id: true,
              lockedVersion: {
                select: {
                  id: true,
                  versionNumber: true,
                  title: true,
                  summary: true,
                  description: true,
                  externalLinksJson: true,
                  submittedAt: true,
                  mediaAttachments: {
                    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
                    select: {
                      sortOrder: true,
                      mediaAsset: {
                        select: {
                          id: true,
                          resourceType: true,
                          category: true,
                          secureUrl: true,
                          thumbnailUrl: true,
                          mimeType: true,
                          width: true,
                          height: true,
                          durationSec: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          score: {
            include: {
              draftItems: {
                orderBy: [{ criterionId: 'asc' }],
              },
              revisions: {
                where: { status: 'FINALIZED' },
                take: 1,
                include: {
                  criterionScores: {
                    orderBy: [{ criterionId: 'asc' }],
                  },
                },
              },
            },
          },
        },
      }),
    ]);

    if (!assignment.submission.lockedVersion) {
      throw new ConflictException('Submission locked version is missing.');
    }

    return {
      competition: this.toJudgeCompetitionSummary(competition),
      criteria: criteria.map((item) => this.toJudgeCriterionResponse(item)),
      submission: this.toAssignedSubmissionResponse(
        assignment.submission.id,
        assignment.id,
        assignment.status,
        assignment.submission.lockedVersion,
        assignment.score,
      ),
    };
  }

  private toJudgeCompetitionSummary(competition: {
    id: string;
    slug: string;
    title: string;
    judgingStart: Date;
    judgingEnd: Date;
  }): JudgeCompetitionSummaryResponse {
    return {
      id: competition.id,
      slug: competition.slug,
      title: competition.title,
      judgingStart: competition.judgingStart.toISOString(),
      judgingEnd: competition.judgingEnd.toISOString(),
    };
  }

  private toJudgeCriterionResponse(criterion: {
    id: string;
    name: string;
    description: string | null;
    maxScore: number;
    weightBps: number;
    sortOrder: number;
    isRequired: boolean;
  }): JudgeActiveCriterionResponse {
    return {
      id: criterion.id,
      name: criterion.name,
      description: criterion.description,
      maxScore: criterion.maxScore,
      weightBps: criterion.weightBps,
      sortOrder: criterion.sortOrder,
      isRequired: criterion.isRequired,
    };
  }

  private toAssignedSubmissionResponse(
    submissionId: string,
    assignmentId: string,
    assignmentStatus: SubmissionJudgeAssignmentStatus,
    lockedVersion: {
      id: string;
      versionNumber: number;
      title: string;
      summary: string;
      description: string | null;
      externalLinksJson: Prisma.JsonValue;
      submittedAt: Date;
      mediaAttachments: Array<{
        sortOrder: number;
        mediaAsset: {
          id: string;
          resourceType: string;
          category: string;
          secureUrl: string | null;
          thumbnailUrl: string | null;
          mimeType: string;
          width: number | null;
          height: number | null;
          durationSec: number | null;
        };
      }>;
    },
    score: {
      id: string;
      draftOverallComment: string | null;
      updatedAt: Date;
      draftItems: Array<{
        criterionId: string;
        rawScore: Prisma.Decimal;
        comment: string | null;
      }>;
      revisions: Array<{
        id: string;
        revisionNumber: number;
        weightedScore: Prisma.Decimal;
        overallComment: string | null;
        createdAt: Date;
        criterionScores: Array<{
          criterionId: string;
          rawScore: Prisma.Decimal;
          comment: string | null;
        }>;
      }>;
    } | null,
  ): JudgeAssignedSubmissionResponse {
    const finalizedRevision = score?.revisions[0] ?? null;
    const isFinalized = finalizedRevision !== null;
    const hasDraft = score !== null && !isFinalized;
    const scoreStatus: 'NONE' | 'DRAFT' | 'FINALIZED' = isFinalized
      ? 'FINALIZED'
      : hasDraft
        ? 'DRAFT'
        : 'NONE';

    const mappedScore: JudgeOwnScoreResponse | null = score
      ? {
          id: score.id,
          status: scoreStatus,
          hasDraft,
          isFinalized,
          weightedScore: isFinalized ? finalizedRevision.weightedScore.toFixed(4) : null,
          revisionNumber: isFinalized ? finalizedRevision.revisionNumber : null,
          finalizedAt: isFinalized ? finalizedRevision.createdAt.toISOString() : null,
          overallComment: isFinalized
            ? finalizedRevision.overallComment
            : score.draftOverallComment,
          items: isFinalized
            ? finalizedRevision.criterionScores.map((item) => ({
                criterionId: item.criterionId,
                rawScore: Number(item.rawScore),
                comment: item.comment,
              }))
            : score.draftItems.map((item) => ({
                criterionId: item.criterionId,
                rawScore: Number(item.rawScore),
                comment: item.comment,
              })),
          updatedAt: (isFinalized ? finalizedRevision.createdAt : score.updatedAt).toISOString(),
        }
      : null;

    return {
      submissionId,
      assignmentId,
      assignmentStatus,
      lockedVersion: {
        id: lockedVersion.id,
        versionNumber: lockedVersion.versionNumber,
        title: lockedVersion.title,
        summary: lockedVersion.summary,
        description: lockedVersion.description,
        externalLinks: Array.isArray(lockedVersion.externalLinksJson)
          ? lockedVersion.externalLinksJson
          : [],
        media: lockedVersion.mediaAttachments.map((att) => ({
          mediaAssetId: att.mediaAsset.id,
          sortOrder: att.sortOrder,
          resourceType: att.mediaAsset.resourceType,
          category: att.mediaAsset.category,
          secureUrl: att.mediaAsset.secureUrl,
          thumbnailUrl: att.mediaAsset.thumbnailUrl,
          mimeType: att.mediaAsset.mimeType,
          width: att.mediaAsset.width,
          height: att.mediaAsset.height,
          durationSec: att.mediaAsset.durationSec,
        })),
        submittedAt: lockedVersion.submittedAt.toISOString(),
      },
      scoreStatus,
      hasDraft,
      isFinalized,
      score: mappedScore,
    };
  }
}
