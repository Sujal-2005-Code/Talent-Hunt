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
  CompetitionsSubmissionsService,
  type SubmissionDraftResponse,
} from './competitions-submissions.service';
import { AttachSubmissionMediaDto } from './dto/attach-submission-media.dto';
import { CreateSubmissionDraftDto } from './dto/create-submission-draft.dto';
import { UpdateSubmissionDraftDto } from './dto/update-submission-draft.dto';

@Controller('competitions/:slug/submission')
@UseGuards(SessionAuthGuard, RbacGuard)
@RequireRoles(UserRole.TALENT)
@RequirePermissions('competition:participate')
export class CompetitionsSubmissionsController {
  constructor(private readonly submissionsService: CompetitionsSubmissionsService) {}

  @Post('draft')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.CREATED)
  async createIndividualDraft(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Body() dto: CreateSubmissionDraftDto,
  ): Promise<ApiSuccessResponse<{ submission: SubmissionDraftResponse }>> {
    const data = await this.submissionsService.createIndividualDraft(user, slug, dto);
    return createSuccessResponse(data);
  }

  @Patch('draft')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async updateIndividualDraft(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Body() dto: UpdateSubmissionDraftDto,
  ): Promise<ApiSuccessResponse<{ submission: SubmissionDraftResponse }>> {
    const data = await this.submissionsService.updateIndividualDraft(user, slug, dto);
    return createSuccessResponse(data);
  }

  @Post('media')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.CREATED)
  async attachSubmissionMedia(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Body() dto: AttachSubmissionMediaDto,
  ): Promise<ApiSuccessResponse<{ submission: SubmissionDraftResponse }>> {
    const data = await this.submissionsService.attachSubmissionMedia(user, slug, dto);
    return createSuccessResponse(data);
  }

  @Delete('media/:submissionMediaId')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async detachSubmissionMedia(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Param('submissionMediaId') submissionMediaId: string,
  ): Promise<ApiSuccessResponse<{ submission: SubmissionDraftResponse }>> {
    const data = await this.submissionsService.detachSubmissionMedia(user, slug, submissionMediaId);
    return createSuccessResponse(data);
  }

  @Get()
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getIndividualSubmission(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
  ): Promise<ApiSuccessResponse<{ submission: SubmissionDraftResponse }>> {
    const data = await this.submissionsService.getIndividualSubmission(user, slug);
    return createSuccessResponse(data);
  }
}
