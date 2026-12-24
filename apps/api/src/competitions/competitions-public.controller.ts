import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { type ApiSuccessResponse, createSuccessResponse } from '../common/dto/api-response';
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
