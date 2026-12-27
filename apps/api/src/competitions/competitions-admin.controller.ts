import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { OriginCsrfGuard } from '../auth/origin-csrf.guard';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { type ApiSuccessResponse, createSuccessResponse } from '../common/dto/api-response';
import { CurrentUser, RequirePermissions, RequireRoles } from '../rbac/rbac.decorators';
import { RbacGuard } from '../rbac/rbac.guard';
import {
  type AdminCompetitionResponse,
  CompetitionsAdminService,
} from './competitions-admin.service';
import {
  type AdminCertificateResponse,
  CompetitionsCertificatesService,
  type IssueCertificatesResponse,
  type ListAdminCertificatesResponse,
} from './competitions-certificates.service';
import {
  type CompetitionJudgeResponse,
  CompetitionsJudgingService,
  type JudgeConflictDeclarationResponse,
  type ListAdminSubmissionScoresResponse,
  type ListEligibleJudgesResponse,
  type ListSubmissionJudgeAssignmentsResponse,
  type SubmissionAssignmentMutationResponse,
} from './competitions-judging.service';
import {
  type AdminResultsPreviewResponse,
  type AdminResultsPublishResponse,
  CompetitionsResultsService,
} from './competitions-results.service';
import {
  type CompetitionRubricListResponse,
  type CompetitionRubricMutationResponse,
  CompetitionsRubricService,
} from './competitions-rubric.service';
import {
  CompetitionsSubmissionsService,
  type ListAdminCompetitionSubmissionsResponse,
  type LockCompetitionSubmissionsResponse,
  type SubmissionDraftResponse,
} from './competitions-submissions.service';
import { AddCompetitionJudgeDto } from './dto/add-competition-judge.dto';
import { AssignSubmissionJudgeDto } from './dto/assign-submission-judge.dto';
import { CancelCompetitionDto } from './dto/cancel-competition.dto';
import {
  CorrectSubmissionScoreDto,
  type CorrectSubmissionScoreResponseContract,
} from './dto/correct-submission-score.dto';
import { CreateCompetitionDto } from './dto/create-competition.dto';
import { CreateEvaluationCriterionDto } from './dto/create-evaluation-criterion.dto';
import { IssueCompetitionCertificatesDto } from './dto/issue-competition-certificates.dto';
import { ListAdminCompetitionsQueryDto } from './dto/list-admin-competitions-query.dto';
import { ListAdminSubmissionsQueryDto } from './dto/list-admin-submissions-query.dto';
import { ListEligibleJudgesQueryDto } from './dto/list-eligible-judges-query.dto';
import { PublishCompetitionResultsDto } from './dto/publish-competition-results.dto';
import { RemoveCompetitionJudgeDto } from './dto/remove-competition-judge.dto';
import { RemoveSubmissionJudgeDto } from './dto/remove-submission-judge.dto';
import { ReopenSubmissionDto } from './dto/reopen-submission.dto';
import { ResolveJudgeConflictDto } from './dto/resolve-judge-conflict.dto';
import { RevokeCompetitionCertificateDto } from './dto/revoke-competition-certificate.dto';
import { UpdateCompetitionDto } from './dto/update-competition.dto';
import { UpdateEvaluationCriterionDto } from './dto/update-evaluation-criterion.dto';

@Controller('admin/competitions')
@UseGuards(SessionAuthGuard, RbacGuard)
@RequireRoles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
@RequirePermissions('admin:access', 'competition:manage')
export class CompetitionsAdminController {
  constructor(
    private readonly competitionsAdminService: CompetitionsAdminService,
    private readonly submissionsService: CompetitionsSubmissionsService,
    private readonly rubricService: CompetitionsRubricService,
    private readonly judgingService: CompetitionsJudgingService,
    private readonly resultsService: CompetitionsResultsService,
    private readonly certificatesService: CompetitionsCertificatesService,
  ) {}

  @Post()
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.CREATED)
  async createCompetition(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Body() dto: CreateCompetitionDto,
  ): Promise<ApiSuccessResponse<{ competition: AdminCompetitionResponse }>> {
    const data = await this.competitionsAdminService.createCompetition(user, dto);
    return createSuccessResponse(data);
  }

  @Get()
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listCompetitions(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Query() query: ListAdminCompetitionsQueryDto,
  ): Promise<
    ApiSuccessResponse<{
      competitions: AdminCompetitionResponse[];
      pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
      };
    }>
  > {
    const data = await this.competitionsAdminService.listAdminCompetitions(user, query);
    return createSuccessResponse(data);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getCompetitionById(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ competition: AdminCompetitionResponse }>> {
    const data = await this.competitionsAdminService.getAdminCompetitionById(user, id);
    return createSuccessResponse(data);
  }

  @Patch(':id')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async updateDraftCompetition(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateCompetitionDto,
  ): Promise<ApiSuccessResponse<{ competition: AdminCompetitionResponse }>> {
    const data = await this.competitionsAdminService.updateDraftCompetition(user, id, dto);
    return createSuccessResponse(data);
  }

  @Post(':id/publish')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async publishCompetition(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ competition: AdminCompetitionResponse }>> {
    const data = await this.competitionsAdminService.publishCompetition(user, id);
    return createSuccessResponse(data);
  }

  @Post(':id/cancel')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async cancelCompetition(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CancelCompetitionDto,
  ): Promise<ApiSuccessResponse<{ competition: AdminCompetitionResponse }>> {
    const data = await this.competitionsAdminService.cancelCompetition(user, id, dto);
    return createSuccessResponse(data);
  }

  @Get(':competitionId/submissions')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listCompetitionSubmissions(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Query() query: ListAdminSubmissionsQueryDto,
  ): Promise<ApiSuccessResponse<ListAdminCompetitionSubmissionsResponse>> {
    const data = await this.submissionsService.listCompetitionSubmissionsByAdmin(
      user,
      competitionId,
      query,
    );
    return createSuccessResponse(data);
  }

  @Post(':competitionId/submissions/lock')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async lockCompetitionSubmissions(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
  ): Promise<ApiSuccessResponse<LockCompetitionSubmissionsResponse>> {
    const data = await this.submissionsService.lockCompetitionSubmissionsByAdmin(
      user,
      competitionId,
    );
    return createSuccessResponse(data);
  }

  @Post(':competitionId/submissions/:submissionId/reopen')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async reopenSubmission(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Param('submissionId') submissionId: string,
    @Body() dto: ReopenSubmissionDto,
  ): Promise<ApiSuccessResponse<{ submission: SubmissionDraftResponse }>> {
    const data = await this.submissionsService.reopenSubmissionByAdmin(
      user,
      competitionId,
      submissionId,
      dto,
    );
    return createSuccessResponse(data);
  }

  @Post(':competitionId/criteria')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.CREATED)
  async createCriterion(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Body() dto: CreateEvaluationCriterionDto,
  ): Promise<ApiSuccessResponse<CompetitionRubricMutationResponse>> {
    const data = await this.rubricService.createCriterion(user, competitionId, dto);
    return createSuccessResponse(data);
  }

  @Get(':competitionId/criteria')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listCriteria(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
  ): Promise<ApiSuccessResponse<CompetitionRubricListResponse>> {
    const data = await this.rubricService.listCriteria(user, competitionId);
    return createSuccessResponse(data);
  }

  @Patch(':competitionId/criteria/:criterionId')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async updateCriterion(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Param('criterionId') criterionId: string,
    @Body() dto: UpdateEvaluationCriterionDto,
  ): Promise<ApiSuccessResponse<CompetitionRubricMutationResponse>> {
    const data = await this.rubricService.updateCriterion(user, competitionId, criterionId, dto);
    return createSuccessResponse(data);
  }

  @Delete(':competitionId/criteria/:criterionId')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async deactivateCriterion(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Param('criterionId') criterionId: string,
  ): Promise<ApiSuccessResponse<CompetitionRubricMutationResponse>> {
    const data = await this.rubricService.deactivateCriterion(user, competitionId, criterionId);
    return createSuccessResponse(data);
  }

  @Post(':competitionId/judges')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.CREATED)
  async addJudge(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Body() dto: AddCompetitionJudgeDto,
  ): Promise<ApiSuccessResponse<{ judge: CompetitionJudgeResponse }>> {
    const data = await this.judgingService.addCompetitionJudge(user, competitionId, dto);
    return createSuccessResponse(data);
  }

  @Get(':competitionId/judges')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listJudges(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
  ): Promise<ApiSuccessResponse<{ judges: CompetitionJudgeResponse[] }>> {
    const data = await this.judgingService.listCompetitionJudges(user, competitionId);
    return createSuccessResponse(data);
  }

  @Get(':competitionId/judges/eligible')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listEligibleJudges(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Query() query: ListEligibleJudgesQueryDto,
  ): Promise<ApiSuccessResponse<ListEligibleJudgesResponse>> {
    const data = await this.judgingService.listEligibleJudges(user, competitionId, query);
    return createSuccessResponse(data);
  }

  @Delete(':competitionId/judges/:judgeUserId')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async removeJudge(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Param('judgeUserId') judgeUserId: string,
    @Body() dto?: RemoveCompetitionJudgeDto,
  ): Promise<ApiSuccessResponse<{ judge: CompetitionJudgeResponse }>> {
    const data = await this.judgingService.removeCompetitionJudge(
      user,
      competitionId,
      judgeUserId,
      dto ?? {},
    );
    return createSuccessResponse(data);
  }

  @Get(':competitionId/submissions/:submissionId/judges')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listSubmissionJudges(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Param('submissionId') submissionId: string,
  ): Promise<ApiSuccessResponse<ListSubmissionJudgeAssignmentsResponse>> {
    const data = await this.judgingService.listSubmissionJudgeAssignments(
      user,
      competitionId,
      submissionId,
    );
    return createSuccessResponse(data);
  }

  @Post(':competitionId/submissions/:submissionId/judges')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.CREATED)
  async assignSubmissionJudge(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Param('submissionId') submissionId: string,
    @Body() dto: AssignSubmissionJudgeDto,
  ): Promise<ApiSuccessResponse<SubmissionAssignmentMutationResponse>> {
    const data = await this.judgingService.assignJudgeToSubmission(
      user,
      competitionId,
      submissionId,
      dto,
    );
    return createSuccessResponse(data);
  }

  @Delete(':competitionId/submissions/:submissionId/judges/:judgeUserId')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async removeSubmissionJudge(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Param('submissionId') submissionId: string,
    @Param('judgeUserId') judgeUserId: string,
    @Body() dto?: RemoveSubmissionJudgeDto,
  ): Promise<ApiSuccessResponse<SubmissionAssignmentMutationResponse>> {
    const data = await this.judgingService.removeSubmissionJudge(
      user,
      competitionId,
      submissionId,
      judgeUserId,
      dto ?? {},
    );
    return createSuccessResponse(data);
  }

  @Get(':competitionId/judging/conflicts')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listJudgingConflicts(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
  ): Promise<ApiSuccessResponse<{ conflicts: JudgeConflictDeclarationResponse[] }>> {
    const data = await this.judgingService.listCompetitionConflicts(user, competitionId);
    return createSuccessResponse(data);
  }

  @Patch(':competitionId/judging/conflicts/:conflictId')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async resolveJudgingConflict(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Param('conflictId') conflictId: string,
    @Body() dto: ResolveJudgeConflictDto,
  ): Promise<
    ApiSuccessResponse<{
      conflict: JudgeConflictDeclarationResponse;
      assignmentStatus: string;
      accessRestored: boolean;
    }>
  > {
    const data = await this.judgingService.resolveConflict(user, competitionId, conflictId, dto);
    return createSuccessResponse(data);
  }

  @Get(':competitionId/submissions/:submissionId/scores')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listSubmissionScores(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Param('submissionId') submissionId: string,
  ): Promise<ApiSuccessResponse<ListAdminSubmissionScoresResponse>> {
    const data = await this.judgingService.listAdminSubmissionFinalizedScores(
      user,
      competitionId,
      submissionId,
    );
    return createSuccessResponse(data);
  }

  @Post(':competitionId/submissions/:submissionId/scores/:submissionScoreId/corrections')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.CREATED)
  async correctSubmissionScore(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Param('submissionId') submissionId: string,
    @Param('submissionScoreId') submissionScoreId: string,
    @Body() dto: CorrectSubmissionScoreDto,
  ): Promise<ApiSuccessResponse<CorrectSubmissionScoreResponseContract>> {
    const data = await this.judgingService.correctSubmissionScore(
      user,
      competitionId,
      submissionId,
      submissionScoreId,
      dto,
    );
    return createSuccessResponse(data);
  }

  @Get(':competitionId/results/preview')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async previewResults(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
  ): Promise<ApiSuccessResponse<AdminResultsPreviewResponse>> {
    const data = await this.resultsService.previewResults(user, competitionId);
    return createSuccessResponse(data);
  }

  @Post(':competitionId/results/publish')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async publishResults(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Body() dto?: PublishCompetitionResultsDto,
  ): Promise<ApiSuccessResponse<AdminResultsPublishResponse>> {
    const data = await this.resultsService.publishResults(user, competitionId, dto ?? {});
    return createSuccessResponse(data);
  }

  @Post(':competitionId/certificates/issue')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async issueCertificates(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Body() dto: IssueCompetitionCertificatesDto,
  ): Promise<ApiSuccessResponse<IssueCertificatesResponse>> {
    const data = await this.certificatesService.issueCertificates(user, competitionId, dto);
    return createSuccessResponse(data);
  }

  @Get(':competitionId/certificates')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listCertificates(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
  ): Promise<ApiSuccessResponse<ListAdminCertificatesResponse>> {
    const data = await this.certificatesService.listAdminCertificates(user, competitionId);
    return createSuccessResponse(data);
  }

  @Post(':competitionId/certificates/:certificateId/revoke')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async revokeCertificate(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('competitionId') competitionId: string,
    @Param('certificateId') certificateId: string,
    @Body() dto: RevokeCompetitionCertificateDto,
  ): Promise<ApiSuccessResponse<{ certificate: AdminCertificateResponse }>> {
    const data = await this.certificatesService.revokeCertificate(
      user,
      competitionId,
      certificateId,
      dto,
    );
    return createSuccessResponse(data);
  }
}
