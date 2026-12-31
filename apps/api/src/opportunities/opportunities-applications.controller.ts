import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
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
import { CreateOpportunityApplicationDto } from './dto/create-opportunity-application.dto';
import { ListMyApplicationsQueryDto } from './dto/list-my-applications-query.dto';
import {
  type CreatorApplicationsListResponse,
  type CreatorOpportunityApplicationItem,
  OpportunitiesService,
} from './opportunities.service';

@Controller()
@UseGuards(SessionAuthGuard, RbacGuard)
@RequireRoles(UserRole.TALENT)
@RequirePermissions('opportunity:apply')
export class OpportunitiesApplicationsController {
  constructor(private readonly opportunitiesService: OpportunitiesService) {}

  @Post('opportunities/:id/apply')
  @UseGuards(OriginCsrfGuard)
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  @HttpCode(HttpStatus.CREATED)
  async applyToOpportunity(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CreateOpportunityApplicationDto,
  ): Promise<ApiSuccessResponse<{ application: CreatorOpportunityApplicationItem }>> {
    const data = await this.opportunitiesService.applyToOpportunity(user, id, dto);
    return createSuccessResponse(data);
  }

  @Get('opportunities/:id/my-application')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getMyOpportunityApplication(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ application: CreatorOpportunityApplicationItem | null }>> {
    const data = await this.opportunitiesService.getMyOpportunityApplication(user, id);
    return createSuccessResponse(data);
  }

  @Get('applications/me')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listMyApplications(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Query() query: ListMyApplicationsQueryDto,
  ): Promise<ApiSuccessResponse<CreatorApplicationsListResponse>> {
    const data = await this.opportunitiesService.listMyApplications(user, query);
    return createSuccessResponse(data);
  }
}
