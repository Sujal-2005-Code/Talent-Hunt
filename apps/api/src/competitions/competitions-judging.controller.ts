import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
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
  CompetitionsJudgingService,
  type JudgeAssignedSubmissionDetailResponse,
  type JudgeAssignedSubmissionsListResponse,
  type JudgeConflictDeclarationResponse,
  type JudgeFinalizeScoreResponse,
} from './competitions-judging.service';
import { DeclareJudgeConflictDto } from './dto/declare-judge-conflict.dto';
import { UpsertScoreDraftDto } from './dto/upsert-score-draft.dto';

@Controller('competitions/:slug/judging')
@UseGuards(SessionAuthGuard, RbacGuard)
@RequireRoles(UserRole.JUDGE)
@RequirePermissions('competition:view_assigned')
export class CompetitionsJudgingController {
  constructor(private readonly judgingService: CompetitionsJudgingService) {}

  @Post('conflicts')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.CREATED)
  async declareConflict(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Body() dto: DeclareJudgeConflictDto,
  ): Promise<ApiSuccessResponse<{ conflict: JudgeConflictDeclarationResponse }>> {
    const data = await this.judgingService.declareConflict(user, slug, dto);
    return createSuccessResponse(data);
  }

  @Get('conflicts')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listMyConflicts(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
  ): Promise<ApiSuccessResponse<{ conflicts: JudgeConflictDeclarationResponse[] }>> {
    const data = await this.judgingService.listMyConflicts(user, slug);
    return createSuccessResponse(data);
  }

  @Get('submissions')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listAssignedSubmissions(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
  ): Promise<ApiSuccessResponse<JudgeAssignedSubmissionsListResponse>> {
    const data = await this.judgingService.listAssignedSubmissions(user, slug);
    return createSuccessResponse(data);
  }

  @Get('submissions/:submissionId')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getAssignedSubmission(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Param('submissionId') submissionId: string,
  ): Promise<ApiSuccessResponse<JudgeAssignedSubmissionDetailResponse>> {
    const data = await this.judgingService.getAssignedSubmission(user, slug, submissionId);
    return createSuccessResponse(data);
  }

  @Put('submissions/:submissionId/score')
  @UseGuards(OriginCsrfGuard)
  @RequirePermissions('competition:view_assigned', 'competition:score_assigned')
  @HttpCode(HttpStatus.OK)
  async upsertScoreDraft(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Param('submissionId') submissionId: string,
    @Body() dto: UpsertScoreDraftDto,
  ): Promise<ApiSuccessResponse<JudgeAssignedSubmissionDetailResponse>> {
    const data = await this.judgingService.upsertScoreDraft(user, slug, submissionId, dto);
    return createSuccessResponse(data);
  }

  @Post('submissions/:submissionId/score/finalize')
  @UseGuards(OriginCsrfGuard)
  @RequirePermissions('competition:view_assigned', 'competition:score_assigned')
  @HttpCode(HttpStatus.OK)
  async finalizeScore(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Param('submissionId') submissionId: string,
  ): Promise<ApiSuccessResponse<JudgeFinalizeScoreResponse>> {
    const data = await this.judgingService.finalizeScore(user, slug, submissionId);
    return createSuccessResponse(data);
  }
}
