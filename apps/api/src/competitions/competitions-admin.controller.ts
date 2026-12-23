import {
  Body,
  Controller,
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
  CompetitionsSubmissionsService,
  type LockCompetitionSubmissionsResponse,
  type SubmissionDraftResponse,
} from './competitions-submissions.service';
import { CancelCompetitionDto } from './dto/cancel-competition.dto';
import { CreateCompetitionDto } from './dto/create-competition.dto';
import { ListAdminCompetitionsQueryDto } from './dto/list-admin-competitions-query.dto';
import { ReopenSubmissionDto } from './dto/reopen-submission.dto';
import { UpdateCompetitionDto } from './dto/update-competition.dto';

@Controller('admin/competitions')
@UseGuards(SessionAuthGuard, RbacGuard)
@RequireRoles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
@RequirePermissions('admin:access', 'competition:manage')
export class CompetitionsAdminController {
  constructor(
    private readonly competitionsAdminService: CompetitionsAdminService,
    private readonly submissionsService: CompetitionsSubmissionsService,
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
}
