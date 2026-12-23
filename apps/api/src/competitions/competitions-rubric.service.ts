import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CompetitionStatus,
  type EvaluationCriterion,
  JudgingAuditAction,
  Prisma,
} from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateEvaluationCriterionDto } from './dto/create-evaluation-criterion.dto';
import type { UpdateEvaluationCriterionDto } from './dto/update-evaluation-criterion.dto';

const ID_FORMAT_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export interface EvaluationCriterionResponse {
  id: string;
  competitionId: string;
  name: string;
  description: string | null;
  maxScore: number;
  weightBps: number;
  sortOrder: number;
  isRequired: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CompetitionRubricListResponse {
  competitionId: string;
  criteria: EvaluationCriterionResponse[];
  totalActiveWeightBps: number;
  isFrozen: boolean;
}

export interface CompetitionRubricMutationResponse {
  criterion: EvaluationCriterionResponse;
  totalActiveWeightBps: number;
}

@Injectable()
export class CompetitionsRubricService {
  constructor(private readonly prisma: PrismaService) {}

  async createCriterion(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    dto: CreateEvaluationCriterionDto,
  ): Promise<CompetitionRubricMutationResponse> {
    const competitionId = rawCompetitionId.trim();
    if (!ID_FORMAT_REGEX.test(competitionId)) {
      throw new BadRequestException('Invalid competition identifier.');
    }

    return this.prisma.$transaction(async (tx) => {
      const competition = await this.lockMutableCompetitionAndAuthorize(
        tx,
        authUser,
        competitionId,
      );
      await this.assertRubricNotFrozen(tx, competition.id);

      const created = await tx.evaluationCriterion.create({
        data: {
          competitionId: competition.id,
          name: dto.name,
          description: dto.description ?? null,
          maxScore: dto.maxScore,
          weightBps: dto.weightBps,
          sortOrder: dto.sortOrder ?? 0,
          isRequired: dto.isRequired ?? true,
          isActive: true,
        },
      });

      await tx.judgingAuditLog.create({
        data: {
          competitionId: competition.id,
          actorUserId: authUser.id,
          action: JudgingAuditAction.CRITERION_CREATED,
          metadata: {
            criterionId: created.id,
            name: created.name,
            description: created.description,
            maxScore: created.maxScore,
            weightBps: created.weightBps,
            sortOrder: created.sortOrder,
            isRequired: created.isRequired,
          },
        },
      });

      const totalActiveWeightBps = await this.computeActiveWeightBps(tx, competition.id);
      return {
        criterion: this.toCriterionResponse(created),
        totalActiveWeightBps,
      };
    });
  }

  async listCriteria(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
  ): Promise<CompetitionRubricListResponse> {
    const competitionId = rawCompetitionId.trim();
    if (!ID_FORMAT_REGEX.test(competitionId)) {
      throw new BadRequestException('Invalid competition identifier.');
    }

    const competition = await this.prisma.competition.findUnique({
      where: { id: competitionId },
      select: { id: true, createdById: true },
    });

    if (!competition) {
      throw new NotFoundException('Competition not found.');
    }

    this.assertCanManageCompetition(authUser, competition.createdById);

    const [criteria, assignmentCount] = await Promise.all([
      this.prisma.evaluationCriterion.findMany({
        where: { competitionId: competition.id },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.submissionJudgeAssignment.count({
        where: { competitionId: competition.id },
      }),
    ]);

    const totalActiveWeightBps = criteria
      .filter((item) => item.isActive)
      .reduce((sum, item) => sum + item.weightBps, 0);

    return {
      competitionId: competition.id,
      criteria: criteria.map((item) => this.toCriterionResponse(item)),
      totalActiveWeightBps,
      isFrozen: assignmentCount > 0,
    };
  }

  async updateCriterion(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    rawCriterionId: string,
    dto: UpdateEvaluationCriterionDto,
  ): Promise<CompetitionRubricMutationResponse> {
    const competitionId = rawCompetitionId.trim();
    const criterionId = rawCriterionId.trim();
    if (!ID_FORMAT_REGEX.test(competitionId) || !ID_FORMAT_REGEX.test(criterionId)) {
      throw new BadRequestException('Invalid competition or criterion identifier.');
    }

    const hasAnyField =
      dto.name !== undefined ||
      dto.description !== undefined ||
      dto.maxScore !== undefined ||
      dto.weightBps !== undefined ||
      dto.sortOrder !== undefined ||
      dto.isRequired !== undefined;

    if (!hasAnyField) {
      throw new BadRequestException('At least one rubric criterion field must be provided.');
    }

    return this.prisma.$transaction(async (tx) => {
      const competition = await this.lockMutableCompetitionAndAuthorize(
        tx,
        authUser,
        competitionId,
      );
      await this.assertRubricNotFrozen(tx, competition.id);

      const existing = await tx.evaluationCriterion.findFirst({
        where: { id: criterionId, competitionId: competition.id },
      });

      if (!existing) {
        throw new NotFoundException('Evaluation criterion not found.');
      }

      if (!existing.isActive) {
        throw new ConflictException('Deactivated evaluation criteria cannot be updated.');
      }

      const updateData: Prisma.EvaluationCriterionUpdateInput = {};
      const changedFields: Record<string, { before: unknown; after: unknown }> = {};

      if (dto.name !== undefined && dto.name !== existing.name) {
        updateData.name = dto.name;
        changedFields.name = { before: existing.name, after: dto.name };
      }
      if (dto.description !== undefined && dto.description !== existing.description) {
        updateData.description = dto.description;
        changedFields.description = { before: existing.description, after: dto.description };
      }
      if (dto.maxScore !== undefined && dto.maxScore !== existing.maxScore) {
        updateData.maxScore = dto.maxScore;
        changedFields.maxScore = { before: existing.maxScore, after: dto.maxScore };
      }
      if (dto.weightBps !== undefined && dto.weightBps !== existing.weightBps) {
        updateData.weightBps = dto.weightBps;
        changedFields.weightBps = { before: existing.weightBps, after: dto.weightBps };
      }
      if (dto.sortOrder !== undefined && dto.sortOrder !== existing.sortOrder) {
        updateData.sortOrder = dto.sortOrder;
        changedFields.sortOrder = { before: existing.sortOrder, after: dto.sortOrder };
      }
      if (dto.isRequired !== undefined && dto.isRequired !== existing.isRequired) {
        updateData.isRequired = dto.isRequired;
        changedFields.isRequired = { before: existing.isRequired, after: dto.isRequired };
      }

      const updated =
        Object.keys(updateData).length > 0
          ? await tx.evaluationCriterion.update({
              where: { id: existing.id },
              data: updateData,
            })
          : existing;

      await tx.judgingAuditLog.create({
        data: {
          competitionId: competition.id,
          actorUserId: authUser.id,
          action: JudgingAuditAction.CRITERION_UPDATED,
          metadata: {
            criterionId: updated.id,
            changedFields: changedFields as Prisma.InputJsonValue,
          },
        },
      });

      const totalActiveWeightBps = await this.computeActiveWeightBps(tx, competition.id);
      return {
        criterion: this.toCriterionResponse(updated),
        totalActiveWeightBps,
      };
    });
  }

  async deactivateCriterion(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    rawCriterionId: string,
  ): Promise<CompetitionRubricMutationResponse> {
    const competitionId = rawCompetitionId.trim();
    const criterionId = rawCriterionId.trim();
    if (!ID_FORMAT_REGEX.test(competitionId) || !ID_FORMAT_REGEX.test(criterionId)) {
      throw new BadRequestException('Invalid competition or criterion identifier.');
    }

    return this.prisma.$transaction(async (tx) => {
      const competition = await this.lockMutableCompetitionAndAuthorize(
        tx,
        authUser,
        competitionId,
      );
      await this.assertRubricNotFrozen(tx, competition.id);

      const existing = await tx.evaluationCriterion.findFirst({
        where: { id: criterionId, competitionId: competition.id },
      });

      if (!existing) {
        throw new NotFoundException('Evaluation criterion not found.');
      }

      if (!existing.isActive) {
        throw new ConflictException('Evaluation criterion is already deactivated.');
      }

      const updated = await tx.evaluationCriterion.update({
        where: { id: existing.id },
        data: { isActive: false },
      });

      await tx.judgingAuditLog.create({
        data: {
          competitionId: competition.id,
          actorUserId: authUser.id,
          action: JudgingAuditAction.CRITERION_DEACTIVATED,
          metadata: {
            criterionId: updated.id,
            name: updated.name,
            maxScore: updated.maxScore,
            weightBps: updated.weightBps,
            changedFields: {
              isActive: { before: true, after: false },
            },
          },
        },
      });

      const totalActiveWeightBps = await this.computeActiveWeightBps(tx, competition.id);
      return {
        criterion: this.toCriterionResponse(updated),
        totalActiveWeightBps,
      };
    });
  }

  private async lockMutableCompetitionAndAuthorize(
    tx: Prisma.TransactionClient,
    authUser: SessionAuthenticatedUser,
    competitionId: string,
  ): Promise<{ id: string; status: CompetitionStatus; createdById: string }> {
    const locked = await tx.$queryRaw<
      Array<{ id: string; status: CompetitionStatus; createdById: string }>
    >`
      SELECT id, status, created_by_id AS "createdById"
      FROM competitions
      WHERE id = ${competitionId}
      FOR UPDATE
    `;

    const competition = locked[0];
    if (!competition) {
      throw new NotFoundException('Competition not found.');
    }

    this.assertCanManageCompetition(authUser, competition.createdById);

    if (
      competition.status !== CompetitionStatus.DRAFT &&
      competition.status !== CompetitionStatus.PUBLISHED
    ) {
      throw new ConflictException(
        `Rubric criteria cannot be modified when competition status is ${competition.status}.`,
      );
    }

    return competition;
  }

  private assertCanManageCompetition(
    authUser: SessionAuthenticatedUser,
    competitionCreatedById: string,
  ): void {
    const hasManageAll = authUser.permissions.includes('competition:manage_all');
    if (!hasManageAll && competitionCreatedById !== authUser.id) {
      throw new ForbiddenException(
        'You do not have permission to manage rubric criteria for this competition.',
      );
    }
  }

  private async assertRubricNotFrozen(
    tx: Prisma.TransactionClient,
    competitionId: string,
  ): Promise<void> {
    const existingAssignment = await tx.submissionJudgeAssignment.findFirst({
      where: { competitionId },
      select: { id: true },
    });

    if (existingAssignment) {
      throw new ConflictException('Evaluation rubric is frozen after the first judge assignment.');
    }
  }

  private async computeActiveWeightBps(
    tx: Prisma.TransactionClient,
    competitionId: string,
  ): Promise<number> {
    const aggregate = await tx.evaluationCriterion.aggregate({
      where: { competitionId, isActive: true },
      _sum: { weightBps: true },
    });
    return aggregate._sum.weightBps ?? 0;
  }

  private toCriterionResponse(criterion: EvaluationCriterion): EvaluationCriterionResponse {
    return {
      id: criterion.id,
      competitionId: criterion.competitionId,
      name: criterion.name,
      description: criterion.description,
      maxScore: criterion.maxScore,
      weightBps: criterion.weightBps,
      sortOrder: criterion.sortOrder,
      isRequired: criterion.isRequired,
      isActive: criterion.isActive,
      createdAt: criterion.createdAt.toISOString(),
      updatedAt: criterion.updatedAt.toISOString(),
    };
  }
}
