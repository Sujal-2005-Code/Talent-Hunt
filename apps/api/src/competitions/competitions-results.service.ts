import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CompetitionAuditAction,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionStatus,
  CompetitionTeamMemberStatus,
  JudgeConflictDeclarationStatus,
  JudgingAuditAction,
  Prisma,
  ProfileVisibility,
  SubmissionJudgeAssignmentStatus,
  SubmissionScoreRevisionStatus,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import { MINIMUM_JUDGES_PER_SUBMISSION } from './competitions-judging.service';
import type { PublishCompetitionResultsDto } from './dto/publish-competition-results.dto';

const ID_FORMAT_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const SLUG_FORMAT_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface ResultsPublicationBlocker {
  code:
    | 'COMPETITION_NOT_PUBLISHED'
    | 'COMPETITION_ALREADY_COMPLETED'
    | 'JUDGING_NOT_ENDED'
    | 'NO_ELIGIBLE_SUBMISSIONS'
    | 'UNFINISHED_ASSIGNMENTS'
    | 'PENDING_CONFLICTS'
    | 'INSUFFICIENT_FINALIZED_SCORES'
    | 'MISSING_LOCKED_VERSION_SCORE';
  message: string;
  submissionId?: string;
}

export interface RankedResultSummary {
  submissionId: string;
  registrationId: string;
  lockedVersionId: string;
  rank: number;
  aggregatedScore: string;
  judgeCount: number;
  awardTitle: string | null;
}

export interface AdminResultsPreviewResponse {
  competitionId: string;
  status: CompetitionStatus;
  judgingEnd: string;
  canPublish: boolean;
  blockers: ResultsPublicationBlocker[];
  results: RankedResultSummary[];
}

export interface AdminResultsPublishResponse {
  competitionId: string;
  status: CompetitionStatus;
  publishedAt: string;
  resultCount: number;
  results: RankedResultSummary[];
}

export interface PublicCompetitionResultEntry {
  rank: number;
  aggregatedScore: string;
  awardTitle: string | null;
  submissionId: string;
  submissionTitle: string;
  participantType: 'INDIVIDUAL' | 'TEAM';
  participantDisplayName: string;
  participantUsername: string | null;
  publishedAt: string;
}

export interface PublicCompetitionResultsResponse {
  competition: {
    id: string;
    slug: string;
    title: string;
    participationMode: CompetitionParticipationMode;
    status: CompetitionStatus;
  };
  results: PublicCompetitionResultEntry[];
}

interface ComputedRankedSubmission {
  submissionId: string;
  registrationId: string;
  lockedVersionId: string;
  rank: number;
  aggregatedScore: string;
  judgeCount: number;
  sources: Array<{
    submissionScoreId: string;
    revisionId: string;
    weightedScore: string;
  }>;
}

@Injectable()
export class CompetitionsResultsService {
  constructor(private readonly prisma: PrismaService) {}

  async previewResults(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    referenceDate?: Date,
  ): Promise<AdminResultsPreviewResponse> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');

    return this.prisma.$transaction(async (tx) => {
      const competition = await tx.competition.findUnique({
        where: { id: competitionId },
        select: {
          id: true,
          status: true,
          createdById: true,
          judgingEnd: true,
        },
      });

      if (!competition) {
        throw new NotFoundException('Competition not found.');
      }

      this.assertCanManageCompetition(authUser, competition.createdById);
      const effectiveDate = referenceDate ?? new Date();

      if (competition.status === CompetitionStatus.COMPLETED) {
        const persisted = await tx.competitionResult.findMany({
          where: { competitionId: competition.id },
          orderBy: [{ rank: 'asc' }, { submissionId: 'asc' }],
        });
        return {
          competitionId: competition.id,
          status: competition.status,
          judgingEnd: competition.judgingEnd.toISOString(),
          canPublish: false,
          blockers: [
            {
              code: 'COMPETITION_ALREADY_COMPLETED',
              message: 'Competition results have already been published.',
            },
          ],
          results: persisted.map((row) => ({
            submissionId: row.submissionId,
            registrationId: row.registrationId,
            lockedVersionId: row.lockedVersionId,
            rank: row.rank,
            aggregatedScore: row.aggregatedScore.toFixed(4),
            judgeCount: row.judgeCount,
            awardTitle: row.awardTitle,
          })),
        };
      }

      const evaluation = await this.evaluateEligibilityAndComputeResults(
        tx,
        competition,
        effectiveDate,
      );

      return {
        competitionId: competition.id,
        status: competition.status,
        judgingEnd: competition.judgingEnd.toISOString(),
        canPublish: evaluation.blockers.length === 0,
        blockers: evaluation.blockers,
        results: evaluation.ranked.map((row) => ({
          submissionId: row.submissionId,
          registrationId: row.registrationId,
          lockedVersionId: row.lockedVersionId,
          rank: row.rank,
          aggregatedScore: row.aggregatedScore,
          judgeCount: row.judgeCount,
          awardTitle: null,
        })),
      };
    });
  }

  async publishResults(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    dto: PublishCompetitionResultsDto = {},
    referenceDate?: Date,
  ): Promise<AdminResultsPublishResponse> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');

    return this.prisma.$transaction(async (tx) => {
      // 1. Lock Competition first
      const lockedCompetitions = await tx.$queryRaw<
        Array<{
          id: string;
          status: CompetitionStatus;
          createdById: string;
          judgingEnd: Date;
        }>
      >`
        SELECT
          id,
          status,
          created_by_id AS "createdById",
          judging_end AS "judgingEnd"
        FROM competitions
        WHERE id = ${competitionId}
        FOR UPDATE
      `;

      const competition = lockedCompetitions[0];
      if (!competition) {
        throw new NotFoundException('Competition not found.');
      }

      this.assertCanManageCompetition(authUser, competition.createdById);
      const effectiveDate = referenceDate ?? new Date();

      if (competition.status !== CompetitionStatus.PUBLISHED) {
        throw new ConflictException(
          `Official results can only be published for PUBLISHED competitions (current status: ${competition.status}).`,
        );
      }

      if (effectiveDate < competition.judgingEnd) {
        throw new ConflictException('Official results cannot be published before judgingEnd.');
      }

      // 2. Canonical lock order:
      // Competition -> Team -> Registration -> Submission -> CompetitionJudge -> Assignment -> Conflict -> Score -> Revision
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM competition_teams WHERE competition_id = ${competition.id} ORDER BY id ASC FOR UPDATE
      `;
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM competition_registrations WHERE competition_id = ${competition.id} ORDER BY id ASC FOR UPDATE
      `;
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM competition_submissions WHERE competition_id = ${competition.id} ORDER BY id ASC FOR UPDATE
      `;
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM competition_judges WHERE competition_id = ${competition.id} ORDER BY id ASC FOR UPDATE
      `;
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM submission_judge_assignments WHERE competition_id = ${competition.id} ORDER BY id ASC FOR UPDATE
      `;
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM judge_conflict_declarations WHERE competition_id = ${competition.id} ORDER BY id ASC FOR UPDATE
      `;
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM submission_scores WHERE competition_id = ${competition.id} ORDER BY id ASC FOR UPDATE
      `;
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM submission_score_revisions WHERE competition_id = ${competition.id} ORDER BY id ASC FOR UPDATE
      `;

      // 3. Enforce personal COI / self-judging rules on acting admin (no SUPER_ADMIN bypass)
      await this.assertAdminHasNoPersonalConflict(tx, competition.id, authUser.id);

      // 4. Evaluate eligibility and compute ranked standings
      const evaluation = await this.evaluateEligibilityAndComputeResults(
        tx,
        competition,
        effectiveDate,
      );

      if (evaluation.blockers.length > 0) {
        throw new ConflictException(evaluation.blockers[0]!.message);
      }

      const awardBySubmissionId = new Map<string, string>();
      const eligibleSubmissionIds = new Set(evaluation.ranked.map((r) => r.submissionId));
      for (const award of dto.awards ?? []) {
        if (!eligibleSubmissionIds.has(award.submissionId)) {
          throw new BadRequestException(
            `Award target submission ${award.submissionId} is not an eligible ranked submission in this competition.`,
          );
        }
        awardBySubmissionId.set(award.submissionId, award.awardTitle);
      }

      // 5. Persist CompetitionResult and CompetitionResultSourceRevision while Competition is still PUBLISHED
      const publishedAt = effectiveDate;
      const persistedSummaries: RankedResultSummary[] = [];

      for (const item of evaluation.ranked) {
        const awardTitle = awardBySubmissionId.get(item.submissionId) ?? null;
        const createdResult = await tx.competitionResult.create({
          data: {
            competitionId: competition.id,
            submissionId: item.submissionId,
            registrationId: item.registrationId,
            lockedVersionId: item.lockedVersionId,
            rank: item.rank,
            aggregatedScore: item.aggregatedScore,
            judgeCount: item.judgeCount,
            awardTitle,
            publishedById: authUser.id,
            publishedAt,
          },
        });

        await tx.competitionResultSourceRevision.createMany({
          data: item.sources.map((src) => ({
            resultId: createdResult.id,
            competitionId: competition.id,
            submissionId: item.submissionId,
            submissionScoreId: src.submissionScoreId,
            revisionId: src.revisionId,
            weightedScore: src.weightedScore,
          })),
        });

        persistedSummaries.push({
          submissionId: createdResult.submissionId,
          registrationId: createdResult.registrationId,
          lockedVersionId: createdResult.lockedVersionId,
          rank: createdResult.rank,
          aggregatedScore: createdResult.aggregatedScore.toFixed(4),
          judgeCount: createdResult.judgeCount,
          awardTitle: createdResult.awardTitle,
        });
      }

      // 6. Transition Competition PUBLISHED -> COMPLETED atomically
      await tx.competition.update({
        where: { id: competition.id },
        data: { status: CompetitionStatus.COMPLETED },
      });

      // 7. Write competition and judging audit logs atomically
      await tx.competitionAuditLog.create({
        data: {
          competitionId: competition.id,
          actorUserId: authUser.id,
          action: CompetitionAuditAction.RESULTS_PUBLISHED,
          metadata: {
            resultCount: persistedSummaries.length,
            publishedAt: publishedAt.toISOString(),
          },
        },
      });

      await tx.judgingAuditLog.create({
        data: {
          competitionId: competition.id,
          actorUserId: authUser.id,
          action: JudgingAuditAction.RESULTS_PUBLISHED,
          metadata: {
            resultCount: persistedSummaries.length,
            publishedAt: publishedAt.toISOString(),
          },
        },
      });

      return {
        competitionId: competition.id,
        status: CompetitionStatus.COMPLETED,
        publishedAt: publishedAt.toISOString(),
        resultCount: persistedSummaries.length,
        results: persistedSummaries,
      };
    });
  }

  async getPublicResults(rawSlug: string): Promise<PublicCompetitionResultsResponse> {
    const slug = rawSlug.trim().toLowerCase();
    if (!SLUG_FORMAT_REGEX.test(slug)) {
      throw new NotFoundException('Official results are not available for this competition.');
    }

    const competition = await this.prisma.competition.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        title: true,
        participationMode: true,
        status: true,
      },
    });

    if (!competition || competition.status !== CompetitionStatus.COMPLETED) {
      throw new NotFoundException('Official results are not available for this competition.');
    }

    const rows = await this.prisma.competitionResult.findMany({
      where: { competitionId: competition.id },
      orderBy: [{ rank: 'asc' }, { submissionId: 'asc' }],
      select: {
        rank: true,
        aggregatedScore: true,
        awardTitle: true,
        publishedAt: true,
        submission: {
          select: {
            id: true,
            title: true,
          },
        },
        registration: {
          select: {
            registrationType: true,
            user: {
              select: {
                fullName: true,
                userProfile: {
                  select: {
                    displayName: true,
                    username: true,
                    visibility: true,
                  },
                },
              },
            },
            team: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    });

    return {
      competition: {
        id: competition.id,
        slug: competition.slug,
        title: competition.title,
        participationMode: competition.participationMode,
        status: competition.status,
      },
      results: rows.map((row) => {
        if (row.registration.registrationType === CompetitionRegistrationType.TEAM) {
          return {
            rank: row.rank,
            aggregatedScore: row.aggregatedScore.toFixed(4),
            awardTitle: row.awardTitle,
            submissionId: row.submission.id,
            submissionTitle: row.submission.title,
            participantType: 'TEAM' as const,
            participantDisplayName: row.registration.team?.name ?? 'Team',
            participantUsername: null,
            publishedAt: row.publishedAt.toISOString(),
          };
        }

        const profile = row.registration.user?.userProfile;
        const isPublicProfile = profile?.visibility === ProfileVisibility.PUBLIC;
        return {
          rank: row.rank,
          aggregatedScore: row.aggregatedScore.toFixed(4),
          awardTitle: row.awardTitle,
          submissionId: row.submission.id,
          submissionTitle: row.submission.title,
          participantType: 'INDIVIDUAL' as const,
          participantDisplayName: isPublicProfile
            ? (profile?.displayName ?? row.registration.user?.fullName ?? 'Participant')
            : 'Private Participant',
          participantUsername: isPublicProfile ? (profile?.username ?? null) : null,
          publishedAt: row.publishedAt.toISOString(),
        };
      }),
    };
  }

  private async evaluateEligibilityAndComputeResults(
    tx: Prisma.TransactionClient,
    competition: { id: string; status: CompetitionStatus; judgingEnd: Date },
    effectiveDate: Date,
  ): Promise<{
    blockers: ResultsPublicationBlocker[];
    ranked: ComputedRankedSubmission[];
  }> {
    const blockers: ResultsPublicationBlocker[] = [];

    if (competition.status !== CompetitionStatus.PUBLISHED) {
      blockers.push({
        code: 'COMPETITION_NOT_PUBLISHED',
        message: `Official results can only be published for PUBLISHED competitions (current status: ${competition.status}).`,
      });
    }

    if (effectiveDate < competition.judgingEnd) {
      blockers.push({
        code: 'JUDGING_NOT_ENDED',
        message: 'Official results cannot be published before judgingEnd.',
      });
    }

    const eligibleSubmissions = await tx.competitionSubmission.findMany({
      where: {
        competitionId: competition.id,
        status: CompetitionSubmissionStatus.LOCKED,
        lockedVersionId: { not: null },
        registration: {
          status: CompetitionRegistrationStatus.REGISTERED,
        },
      },
      orderBy: [{ id: 'asc' }],
      select: {
        id: true,
        registrationId: true,
        lockedVersionId: true,
        judgeAssignments: {
          orderBy: [{ id: 'asc' }],
          select: {
            id: true,
            competitionJudgeId: true,
            status: true,
            conflictDeclarations: {
              select: {
                status: true,
              },
            },
            score: {
              select: {
                id: true,
                lockedVersionId: true,
                revisions: {
                  where: { status: SubmissionScoreRevisionStatus.FINALIZED },
                  select: {
                    id: true,
                    weightedScore: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (eligibleSubmissions.length === 0) {
      blockers.push({
        code: 'NO_ELIGIBLE_SUBMISSIONS',
        message: 'No eligible LOCKED and REGISTERED submissions exist for result publication.',
      });
      return { blockers, ranked: [] };
    }

    const submissionSourcesMap = new Map<
      string,
      {
        registrationId: string;
        lockedVersionId: string;
        sources: Array<{ submissionScoreId: string; revisionId: string; weightedScore: string }>;
      }
    >();
    const sqlInputRows: Array<{ submission_id: string; weighted_score: string }> = [];

    for (const submission of eligibleSubmissions) {
      const lockedVersionId = submission.lockedVersionId!;
      const unfinished = submission.judgeAssignments.filter(
        (a) =>
          a.status === SubmissionJudgeAssignmentStatus.ASSIGNED ||
          a.status === SubmissionJudgeAssignmentStatus.IN_PROGRESS,
      );
      if (unfinished.length > 0) {
        blockers.push({
          code: 'UNFINISHED_ASSIGNMENTS',
          submissionId: submission.id,
          message: `Submission ${submission.id} has unfinished active judge assignments.`,
        });
        continue;
      }

      const pendingConflicts = submission.judgeAssignments.filter((a) =>
        a.conflictDeclarations.some(
          (c) => c.status === JudgeConflictDeclarationStatus.PENDING_REVIEW,
        ),
      );
      if (pendingConflicts.length > 0) {
        blockers.push({
          code: 'PENDING_CONFLICTS',
          submissionId: submission.id,
          message: `Submission ${submission.id} has pending judge conflict declarations.`,
        });
        continue;
      }

      const completedAssignments = submission.judgeAssignments.filter(
        (a) =>
          a.status === SubmissionJudgeAssignmentStatus.COMPLETED &&
          !a.conflictDeclarations.some(
            (c) =>
              c.status === JudgeConflictDeclarationStatus.PENDING_REVIEW ||
              c.status === JudgeConflictDeclarationStatus.CONFIRMED_CONFLICT,
          ),
      );

      const distinctJudgeIds = new Set(completedAssignments.map((a) => a.competitionJudgeId));
      const sources: Array<{
        submissionScoreId: string;
        revisionId: string;
        weightedScore: string;
      }> = [];
      let missingOrMismatched = false;

      for (const assignment of completedAssignments) {
        const score = assignment.score;
        const finalizedRev = score?.revisions[0];
        if (!score || !finalizedRev || score.lockedVersionId !== lockedVersionId) {
          blockers.push({
            code: 'MISSING_LOCKED_VERSION_SCORE',
            submissionId: submission.id,
            message: `Submission ${submission.id} is missing a finalized score matching its locked version.`,
          });
          missingOrMismatched = true;
          break;
        }
        const weightedScoreStr = finalizedRev.weightedScore.toFixed(4);
        sources.push({
          submissionScoreId: score.id,
          revisionId: finalizedRev.id,
          weightedScore: weightedScoreStr,
        });
      }

      if (missingOrMismatched) {
        continue;
      }

      if (distinctJudgeIds.size < MINIMUM_JUDGES_PER_SUBMISSION) {
        blockers.push({
          code: 'INSUFFICIENT_FINALIZED_SCORES',
          submissionId: submission.id,
          message: `Submission ${submission.id} requires at least ${MINIMUM_JUDGES_PER_SUBMISSION} completed, conflict-free finalized judge scores.`,
        });
        continue;
      }

      submissionSourcesMap.set(submission.id, {
        registrationId: submission.registrationId,
        lockedVersionId,
        sources,
      });
      for (const src of sources) {
        sqlInputRows.push({
          submission_id: submission.id,
          weighted_score: src.weightedScore,
        });
      }
    }

    if (blockers.length > 0 || sqlInputRows.length === 0) {
      return { blockers, ranked: [] };
    }

    const rankedRows = await tx.$queryRaw<
      Array<{
        submissionId: string;
        rank: number;
        aggregatedScore: string;
        judgeCount: number;
      }>
    >`
      WITH per_submission AS (
        SELECT
          x.submission_id,
          ROUND(AVG(x.weighted_score), 4) AS aggregated_score,
          COUNT(*)::integer AS judge_count
        FROM jsonb_to_recordset(${JSON.stringify(sqlInputRows)}::jsonb) AS x(
          submission_id text,
          weighted_score numeric(7,4)
        )
        GROUP BY x.submission_id
      )
      SELECT
        submission_id AS "submissionId",
        RANK() OVER (ORDER BY aggregated_score DESC)::integer AS "rank",
        aggregated_score::text AS "aggregatedScore",
        judge_count AS "judgeCount"
      FROM per_submission
      ORDER BY "rank" ASC, submission_id ASC
    `;

    const ranked: ComputedRankedSubmission[] = rankedRows.map((row) => {
      const meta = submissionSourcesMap.get(row.submissionId)!;
      return {
        submissionId: row.submissionId,
        registrationId: meta.registrationId,
        lockedVersionId: meta.lockedVersionId,
        rank: row.rank,
        aggregatedScore: row.aggregatedScore,
        judgeCount: row.judgeCount,
        sources: meta.sources,
      };
    });

    return { blockers: [], ranked };
  }

  private async assertAdminHasNoPersonalConflict(
    tx: Prisma.TransactionClient,
    competitionId: string,
    adminUserId: string,
  ): Promise<void> {
    const eligibleSubmissions = await tx.competitionSubmission.findMany({
      where: {
        competitionId,
        status: CompetitionSubmissionStatus.LOCKED,
        registration: {
          status: CompetitionRegistrationStatus.REGISTERED,
        },
      },
      select: {
        id: true,
        createdById: true,
        submittedById: true,
        registration: {
          select: {
            registrationType: true,
            userId: true,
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

    for (const submission of eligibleSubmissions) {
      if (submission.createdById === adminUserId || submission.submittedById === adminUserId) {
        throw new ConflictException(
          'Conflict of interest: acting administrator created or submitted an eligible entry.',
        );
      }
      if (submission.registration.userId === adminUserId) {
        throw new ConflictException(
          'Conflict of interest: acting administrator is an individual participant in this competition.',
        );
      }
      if (
        submission.registration.registrationType === CompetitionRegistrationType.TEAM &&
        submission.registration.team
      ) {
        if (submission.registration.team.leaderId === adminUserId) {
          throw new ConflictException(
            'Conflict of interest: acting administrator leads a participating team.',
          );
        }
        const membership = await tx.competitionTeamMember.findFirst({
          where: {
            teamId: submission.registration.team.id,
            userId: adminUserId,
            status: {
              in: [CompetitionTeamMemberStatus.ACCEPTED, CompetitionTeamMemberStatus.INVITED],
            },
          },
          select: { id: true },
        });
        if (membership) {
          throw new ConflictException(
            'Conflict of interest: acting administrator is a member of a participating team.',
          );
        }
      }
    }
  }

  private assertCanManageCompetition(
    authUser: SessionAuthenticatedUser,
    competitionCreatedById: string,
  ): void {
    const hasManageAll = authUser.permissions.includes('competition:manage_all');
    if (!hasManageAll && competitionCreatedById !== authUser.id) {
      throw new ForbiddenException(
        'You do not have permission to manage results for this competition.',
      );
    }
  }

  private validateId(rawId: string, label: string): string {
    const trimmed = rawId.trim();
    if (!ID_FORMAT_REGEX.test(trimmed)) {
      throw new BadRequestException(`Invalid ${label} identifier.`);
    }
    return trimmed;
  }
}
