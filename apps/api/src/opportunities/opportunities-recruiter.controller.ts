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
import { CreateOpportunityDto } from './dto/create-opportunity.dto';
import { ListRecruiterOpportunitiesQueryDto } from './dto/list-recruiter-opportunities-query.dto';
import { ListRecruiterOpportunityApplicationsQueryDto } from './dto/list-recruiter-opportunity-applications-query.dto';
import { UpdateOpportunityDto } from './dto/update-opportunity.dto';
import {
  OpportunitiesService,
  type RecruiterOpportunitiesListResponse,
  type RecruiterOpportunityApplicationsListResponse,
  type RecruiterOpportunityResponse,
} from './opportunities.service';

@Controller('recruiter/opportunities')
@UseGuards(SessionAuthGuard, RbacGuard)
@RequireRoles(UserRole.RECRUITER)
@RequirePermissions('opportunity:manage_self')
export class OpportunitiesRecruiterController {
  constructor(private readonly opportunitiesService: OpportunitiesService) {}

  @Post()
  @UseGuards(OriginCsrfGuard)
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  @HttpCode(HttpStatus.CREATED)
  async createOpportunity(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Body() dto: CreateOpportunityDto,
  ): Promise<ApiSuccessResponse<{ opportunity: RecruiterOpportunityResponse }>> {
    const data = await this.opportunitiesService.createOpportunity(user, dto);
    return createSuccessResponse(data);
  }

  @Get()
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listOrganizationOpportunities(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Query() query: ListRecruiterOpportunitiesQueryDto,
  ): Promise<ApiSuccessResponse<RecruiterOpportunitiesListResponse>> {
    const data = await this.opportunitiesService.listOrganizationOpportunities(user, query);
    return createSuccessResponse(data);
  }

  @Get(':id/applications')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listOpportunityApplications(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Query() query: ListRecruiterOpportunityApplicationsQueryDto,
  ): Promise<ApiSuccessResponse<RecruiterOpportunityApplicationsListResponse>> {
    const data = await this.opportunitiesService.listRecruiterOpportunityApplications(
      user,
      id,
      query,
    );
    return createSuccessResponse(data);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getOpportunity(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ opportunity: RecruiterOpportunityResponse }>> {
    const data = await this.opportunitiesService.getRecruiterOpportunityById(user, id);
    return createSuccessResponse(data);
  }

  @Patch(':id')
  @UseGuards(OriginCsrfGuard)
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async updateOpportunity(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateOpportunityDto,
  ): Promise<ApiSuccessResponse<{ opportunity: RecruiterOpportunityResponse }>> {
    const data = await this.opportunitiesService.updateOpportunity(user, id, dto);
    return createSuccessResponse(data);
  }

  @Post(':id/publish')
  @UseGuards(OriginCsrfGuard)
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  @HttpCode(HttpStatus.OK)
  async publishOpportunity(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ opportunity: RecruiterOpportunityResponse }>> {
    const data = await this.opportunitiesService.publishOpportunity(user, id);
    return createSuccessResponse(data);
  }

  @Post(':id/pause')
  @UseGuards(OriginCsrfGuard)
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  @HttpCode(HttpStatus.OK)
  async pauseOpportunity(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ opportunity: RecruiterOpportunityResponse }>> {
    const data = await this.opportunitiesService.pauseOpportunity(user, id);
    return createSuccessResponse(data);
  }

  @Post(':id/close')
  @UseGuards(OriginCsrfGuard)
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  @HttpCode(HttpStatus.OK)
  async closeOpportunity(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ opportunity: RecruiterOpportunityResponse }>> {
    const data = await this.opportunitiesService.closeOpportunity(user, id);
    return createSuccessResponse(data);
  }
}
