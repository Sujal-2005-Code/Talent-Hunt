import { Controller, Get, Header, HttpStatus, Param, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { type ApiSuccessResponse, createSuccessResponse } from '../common/dto/api-response';
import { CurrentUser } from '../rbac/rbac.decorators';
import {
  CompetitionsCertificatesService,
  type RecipientCertificateItem,
} from './competitions-certificates.service';
import {
  CompetitionsPublicService,
  type PublicCompetitionDetails,
  type PublicCompetitionSummary,
} from './competitions-public.service';
import {
  CompetitionsResultsService,
  type PublicCompetitionResultsResponse,
} from './competitions-results.service';
import { ListPublicCompetitionsQueryDto } from './dto/list-public-competitions-query.dto';

@Controller('competitions')
export class CompetitionsPublicController {
  constructor(
    private readonly competitionsPublicService: CompetitionsPublicService,
    private readonly competitionsResultsService: CompetitionsResultsService,
    private readonly certificatesService: CompetitionsCertificatesService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listPublicCompetitions(@Query() query: ListPublicCompetitionsQueryDto): Promise<
    ApiSuccessResponse<{
      competitions: PublicCompetitionSummary[];
      pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
      };
    }>
  > {
    const data = await this.competitionsPublicService.listPublicCompetitions(query);
    return createSuccessResponse(data);
  }

  @Get('me/certificates')
  @UseGuards(SessionAuthGuard)
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getMyCertificates(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): Promise<ApiSuccessResponse<{ certificates: RecipientCertificateItem[] }>> {
    const data = await this.certificatesService.listMyCertificates(user);
    return createSuccessResponse(data);
  }

  @Get('me/certificates/:certificateId/pdf')
  @UseGuards(SessionAuthGuard)
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async downloadMyCertificatePdf(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('certificateId') certificateId: string,
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.certificatesService.generateRecipientCertificatePdf(
      user,
      certificateId,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(HttpStatus.OK).send(result.buffer);
  }

  @Get(':slug')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getPublicCompetitionBySlug(
    @Param('slug') slug: string,
  ): Promise<ApiSuccessResponse<{ competition: PublicCompetitionDetails }>> {
    const data = await this.competitionsPublicService.getPublicCompetitionBySlug(slug);
    return createSuccessResponse(data);
  }

  @Get(':slug/results')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getPublicResults(
    @Param('slug') slug: string,
  ): Promise<ApiSuccessResponse<PublicCompetitionResultsResponse>> {
    const data = await this.competitionsResultsService.getPublicResults(slug);
    return createSuccessResponse(data);
  }
}
