import { Body, Controller, Get, Header, Param, Patch, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { OriginCsrfGuard } from '../auth/origin-csrf.guard';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { type ApiSuccessResponse, createSuccessResponse } from '../common/dto/api-response';
import { CurrentUser, RequirePermissions, RequireRoles } from '../rbac/rbac.decorators';
import { RbacGuard } from '../rbac/rbac.guard';
import { UpdateOpportunityApplicationStatusDto } from './dto/update-opportunity-application-status.dto';
import { OpportunitiesService, type RecruiterApplicationDetailItem } from './opportunities.service';

@Controller('recruiter/applications')
@UseGuards(SessionAuthGuard, RbacGuard)
@RequireRoles(UserRole.RECRUITER)
@RequirePermissions('opportunity:manage_self')
export class OpportunitiesRecruiterApplicationsController {
  constructor(private readonly opportunitiesService: OpportunitiesService) {}

  @Get(':applicationId')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getApplication(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('applicationId') applicationId: string,
  ): Promise<ApiSuccessResponse<{ application: RecruiterApplicationDetailItem }>> {
    const data = await this.opportunitiesService.getRecruiterApplicationById(user, applicationId);
    return createSuccessResponse(data);
  }

  @Patch(':applicationId/status')
  @UseGuards(OriginCsrfGuard)
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async updateApplicationStatus(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('applicationId') applicationId: string,
    @Body() dto: UpdateOpportunityApplicationStatusDto,
  ): Promise<ApiSuccessResponse<{ application: RecruiterApplicationDetailItem }>> {
    const data = await this.opportunitiesService.updateRecruiterApplicationStatus(
      user,
      applicationId,
      dto,
    );
    return createSuccessResponse(data);
  }
}
