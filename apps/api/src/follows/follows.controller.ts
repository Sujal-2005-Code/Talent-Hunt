import {
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { Request } from 'express';
import { extractCookieValue } from '../auth/cookie.utils';
import { OriginCsrfGuard } from '../auth/origin-csrf.guard';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { type SessionAuthenticatedUser, SessionService } from '../auth/session.service';
import { type ApiSuccessResponse, createSuccessResponse } from '../common/dto/api-response';
import { CurrentUser, RequirePermissions, RequireRoles } from '../rbac/rbac.decorators';
import { RbacGuard } from '../rbac/rbac.guard';
import { FollowListQueryDto } from './dto/follow-list-query.dto';
import {
  type FollowMutationResponse,
  FollowsService,
  type FollowStatusResponse,
  type PublicFollowListResponse,
} from './follows.service';

const ENGAGE_ROLES = [
  UserRole.TALENT,
  UserRole.RECRUITER,
  UserRole.JUDGE,
  UserRole.MODERATOR,
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
] as const;

@Controller('users/:username')
export class FollowsController {
  constructor(
    private readonly followsService: FollowsService,
    @Optional() private readonly sessionService?: SessionService,
  ) {}

  @Post('follow')
  @UseGuards(SessionAuthGuard, RbacGuard, OriginCsrfGuard)
  @RequireRoles(...ENGAGE_ROLES)
  @RequirePermissions('content:engage')
  @HttpCode(HttpStatus.OK)
  async followCreator(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('username') username: string,
    @Req() request?: Request,
  ): Promise<ApiSuccessResponse<FollowMutationResponse>> {
    const data = await this.followsService.followCreator(user, username, request?.ip);
    return createSuccessResponse(data);
  }

  @Delete('follow')
  @UseGuards(SessionAuthGuard, RbacGuard, OriginCsrfGuard)
  @RequireRoles(...ENGAGE_ROLES)
  @RequirePermissions('content:engage')
  @HttpCode(HttpStatus.OK)
  async unfollowCreator(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('username') username: string,
    @Req() request?: Request,
  ): Promise<ApiSuccessResponse<FollowMutationResponse>> {
    const data = await this.followsService.unfollowCreator(user, username, request?.ip);
    return createSuccessResponse(data);
  }

  @Get('follow-status')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getFollowStatus(
    @Param('username') username: string,
    @Req() request?: Request,
  ): Promise<ApiSuccessResponse<FollowStatusResponse>> {
    const viewerUserId = await this.resolveOptionalViewerUserId(request);
    const data = await this.followsService.getFollowStatus(username, viewerUserId);
    return createSuccessResponse(data);
  }

  @Get('followers')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getFollowers(
    @Param('username') username: string,
    @Query() query: FollowListQueryDto,
  ): Promise<ApiSuccessResponse<PublicFollowListResponse>> {
    const data = await this.followsService.getFollowers(username, query);
    return createSuccessResponse(data);
  }

  @Get('following')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getFollowing(
    @Param('username') username: string,
    @Query() query: FollowListQueryDto,
  ): Promise<ApiSuccessResponse<PublicFollowListResponse>> {
    const data = await this.followsService.getFollowing(username, query);
    return createSuccessResponse(data);
  }

  private async resolveOptionalViewerUserId(request?: Request): Promise<string | null> {
    if (!request || !this.sessionService) {
      return null;
    }

    try {
      const cookieConfig = this.sessionService.getCookieConfig();
      const rawToken = extractCookieValue(request.headers.cookie, cookieConfig.cookieName);
      if (!rawToken) {
        return null;
      }

      const authenticatedUser = await this.sessionService.validateSession(rawToken);
      return authenticatedUser?.id ?? null;
    } catch {
      return null;
    }
  }
}
