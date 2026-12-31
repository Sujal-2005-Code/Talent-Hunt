import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { type ApiSuccessResponse, createSuccessResponse } from '../common/dto/api-response';
import { ListPublicOpportunitiesQueryDto } from './dto/list-public-opportunities-query.dto';
import {
  OpportunitiesService,
  type PublicOpportunitiesListResponse,
  type PublicOpportunityItem,
} from './opportunities.service';

@Controller('opportunities')
export class OpportunitiesPublicController {
  constructor(private readonly opportunitiesService: OpportunitiesService) {}

  @Get()
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listPublicOpportunities(
    @Query() query: ListPublicOpportunitiesQueryDto,
  ): Promise<ApiSuccessResponse<PublicOpportunitiesListResponse>> {
    const data = await this.opportunitiesService.listPublicOpportunities(query);
    return createSuccessResponse(data);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getPublicOpportunity(
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ opportunity: PublicOpportunityItem }>> {
    const data = await this.opportunitiesService.getPublicOpportunityById(id);
    return createSuccessResponse(data);
  }
}
