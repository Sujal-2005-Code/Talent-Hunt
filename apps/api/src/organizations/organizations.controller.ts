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
import { AddOrganizationMemberDto } from './dto/add-organization-member.dto';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { SubmitOrganizationVerificationDto } from './dto/submit-organization-verification.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import {
  type MyOrganizationResponse,
  type OrganizationMemberResponse,
  type OrganizationMemberSummary,
  type OrganizationVerificationSubmissionResponse,
  OrganizationsService,
  type PublicOrganizationResponse,
} from './organizations.service';

@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Post()
  @UseGuards(SessionAuthGuard, RbacGuard, OriginCsrfGuard)
  @RequireRoles(UserRole.RECRUITER)
  @RequirePermissions('recruiter:manage_org')
  @HttpCode(HttpStatus.CREATED)
  async createOrganization(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Body() dto: CreateOrganizationDto,
  ): Promise<ApiSuccessResponse<{ organization: MyOrganizationResponse }>> {
    const data = await this.organizationsService.createOrganization(user, dto);
    return createSuccessResponse(data);
  }

  @Get('me')
  @UseGuards(SessionAuthGuard, RbacGuard)
  @RequireRoles(UserRole.RECRUITER)
  @RequirePermissions('recruiter:manage_org')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listMyOrganizations(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): Promise<ApiSuccessResponse<{ organizations: MyOrganizationResponse[] }>> {
    const data = await this.organizationsService.listMyOrganizations(user);
    return createSuccessResponse(data);
  }

  @Patch(':id')
  @UseGuards(SessionAuthGuard, RbacGuard, OriginCsrfGuard)
  @RequireRoles(UserRole.RECRUITER)
  @RequirePermissions('recruiter:manage_org')
  async updateOrganization(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateOrganizationDto,
  ): Promise<ApiSuccessResponse<{ organization: MyOrganizationResponse }>> {
    const data = await this.organizationsService.updateOrganization(user, id, dto);
    return createSuccessResponse(data);
  }

  @Get(':id/members')
  @UseGuards(SessionAuthGuard, RbacGuard)
  @RequireRoles(UserRole.RECRUITER)
  @RequirePermissions('recruiter:manage_org')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listMembers(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ members: OrganizationMemberSummary[] }>> {
    const data = await this.organizationsService.listMembers(user, id);
    return createSuccessResponse(data);
  }

  @Post(':id/members')
  @UseGuards(SessionAuthGuard, RbacGuard, OriginCsrfGuard)
  @RequireRoles(UserRole.RECRUITER)
  @RequirePermissions('recruiter:manage_org')
  @HttpCode(HttpStatus.CREATED)
  async addMember(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AddOrganizationMemberDto,
  ): Promise<ApiSuccessResponse<{ member: OrganizationMemberResponse }>> {
    const data = await this.organizationsService.addMember(user, id, dto);
    return createSuccessResponse(data);
  }

  @Delete(':id/members/:memberId')
  @UseGuards(SessionAuthGuard, RbacGuard, OriginCsrfGuard)
  @RequireRoles(UserRole.RECRUITER)
  @RequirePermissions('recruiter:manage_org')
  async removeMember(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Param('memberId') memberId: string,
  ): Promise<ApiSuccessResponse<{ removedMemberId: string }>> {
    const data = await this.organizationsService.removeMember(user, id, memberId);
    return createSuccessResponse(data);
  }

  @Post(':id/verification/submit')
  @UseGuards(SessionAuthGuard, RbacGuard, OriginCsrfGuard)
  @RequireRoles(UserRole.RECRUITER)
  @RequirePermissions('recruiter:manage_org')
  @HttpCode(HttpStatus.OK)
  async submitVerification(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: SubmitOrganizationVerificationDto,
  ): Promise<ApiSuccessResponse<OrganizationVerificationSubmissionResponse>> {
    const data = await this.organizationsService.submitVerification(user, id, dto);
    return createSuccessResponse(data);
  }

  @Get(':slug')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getPublicOrganization(
    @Param('slug') slug: string,
  ): Promise<ApiSuccessResponse<PublicOrganizationResponse>> {
    const data = await this.organizationsService.getPublicOrganizationBySlug(slug);
    return createSuccessResponse(data);
  }
}
