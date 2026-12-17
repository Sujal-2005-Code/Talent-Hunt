import { Controller, Get, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { type SessionAuthenticatedUser } from '../auth/session.service';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { type ApiSuccessResponse, createSuccessResponse } from '../common/dto/api-response';
import { type PermissionKey, type PlatformRole } from './rbac.catalog';
import { CurrentUser, RequirePermissions, RequireRoles } from './rbac.decorators';
import { RbacGuard } from './rbac.guard';

interface RbacScopePayload {
  access: 'granted';
  scope: PlatformRole;
  userId: string;
  roles: PlatformRole[];
}

@Controller('rbac')
@UseGuards(SessionAuthGuard)
export class RbacController {
  @Get('me')
  getAuthorizationContext(@CurrentUser() user: SessionAuthenticatedUser): ApiSuccessResponse<{
    userId: string;
    primaryRole: PlatformRole;
    roles: PlatformRole[];
    permissions: PermissionKey[];
  }> {
    return createSuccessResponse({
      userId: user.id,
      primaryRole: user.role,
      roles: user.roles,
      permissions: user.permissions,
    });
  }

  @Get('talent')
  @UseGuards(RbacGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('portfolio:manage_self')
  getTalentProtectedResource(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): ApiSuccessResponse<RbacScopePayload> {
    return createSuccessResponse({
      access: 'granted',
      scope: UserRole.TALENT,
      userId: user.id,
      roles: user.roles,
    });
  }

  @Get('recruiter')
  @UseGuards(RbacGuard)
  @RequireRoles(UserRole.RECRUITER)
  @RequirePermissions('opportunity:manage_self')
  getRecruiterProtectedResource(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): ApiSuccessResponse<RbacScopePayload> {
    return createSuccessResponse({
      access: 'granted',
      scope: UserRole.RECRUITER,
      userId: user.id,
      roles: user.roles,
    });
  }

  @Get('judge')
  @UseGuards(RbacGuard)
  @RequireRoles(UserRole.JUDGE)
  @RequirePermissions('competition:score_assigned')
  getJudgeProtectedResource(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): ApiSuccessResponse<RbacScopePayload> {
    return createSuccessResponse({
      access: 'granted',
      scope: UserRole.JUDGE,
      userId: user.id,
      roles: user.roles,
    });
  }

  @Get('moderator')
  @UseGuards(RbacGuard)
  @RequireRoles(UserRole.MODERATOR)
  @RequirePermissions('moderation:review_reports')
  getModeratorProtectedResource(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): ApiSuccessResponse<RbacScopePayload> {
    return createSuccessResponse({
      access: 'granted',
      scope: UserRole.MODERATOR,
      userId: user.id,
      roles: user.roles,
    });
  }

  @Get('admin')
  @UseGuards(RbacGuard)
  @RequireRoles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  @RequirePermissions('admin:access')
  getAdminProtectedResource(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): ApiSuccessResponse<RbacScopePayload> {
    return createSuccessResponse({
      access: 'granted',
      scope: UserRole.ADMIN,
      userId: user.id,
      roles: user.roles,
    });
  }

  @Get('super-admin')
  @UseGuards(RbacGuard)
  @RequireRoles(UserRole.SUPER_ADMIN)
  @RequirePermissions('system:super_admin')
  getSuperAdminProtectedResource(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): ApiSuccessResponse<RbacScopePayload> {
    return createSuccessResponse({
      access: 'granted',
      scope: UserRole.SUPER_ADMIN,
      userId: user.id,
      roles: user.roles,
    });
  }
}
