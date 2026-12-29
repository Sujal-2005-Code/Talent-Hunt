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
import { ListAdminOrganizationsQueryDto } from './dto/list-admin-organizations-query.dto';
import {
  ApproveOrganizationVerificationDto,
  RejectOrganizationVerificationDto,
} from './dto/review-organization-verification.dto';
import {
  type AdminOrganizationDetailResponse,
  type AdminOrganizationsListResponse,
  OrganizationsService,
} from './organizations.service';

@Controller('admin/organizations')
@UseGuards(SessionAuthGuard, RbacGuard)
@RequireRoles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
@RequirePermissions('admin:access', 'organization:verify')
export class OrganizationsAdminController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Get()
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listOrganizations(
    @Query() query: ListAdminOrganizationsQueryDto,
  ): Promise<ApiSuccessResponse<AdminOrganizationsListResponse>> {
    const data = await this.organizationsService.listAdminOrganizations(query);
    return createSuccessResponse(data);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getOrganizationDetail(
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<AdminOrganizationDetailResponse>> {
    const data = await this.organizationsService.getAdminOrganizationDetail(id);
    return createSuccessResponse(data);
  }

  @Post(':id/verification/approve')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async approveVerification(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ApproveOrganizationVerificationDto,
  ): Promise<ApiSuccessResponse<AdminOrganizationDetailResponse>> {
    const data = await this.organizationsService.approveVerification(user, id, dto);
    return createSuccessResponse(data);
  }

  @Post(':id/verification/reject')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async rejectVerification(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: RejectOrganizationVerificationDto,
  ): Promise<ApiSuccessResponse<AdminOrganizationDetailResponse>> {
    const data = await this.organizationsService.rejectVerification(user, id, dto);
    return createSuccessResponse(data);
  }
}
