import {
  Controller,
  Delete,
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
import type { PublicFeedResponse } from '../feed/feed-post.utils';
import { CurrentUser, RequirePermissions, RequireRoles } from '../rbac/rbac.decorators';
import { RbacGuard } from '../rbac/rbac.guard';
import { SavedQueryDto } from './dto/saved-query.dto';
import {
  type BookmarkMutationResponse,
  EngagementService,
  type LikeMutationResponse,
} from './engagement.service';

const ENGAGE_ROLES = [
  UserRole.TALENT,
  UserRole.RECRUITER,
  UserRole.JUDGE,
  UserRole.MODERATOR,
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
] as const;

@Controller()
@UseGuards(SessionAuthGuard, RbacGuard)
export class EngagementController {
  constructor(private readonly engagementService: EngagementService) {}

  @Post('posts/:id/like')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(...ENGAGE_ROLES)
  @RequirePermissions('content:engage')
  @HttpCode(HttpStatus.OK)
  async likePost(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<LikeMutationResponse>> {
    const data = await this.engagementService.likePost(user, id);
    return createSuccessResponse(data);
  }

  @Delete('posts/:id/like')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(...ENGAGE_ROLES)
  @RequirePermissions('content:engage')
  @HttpCode(HttpStatus.OK)
  async unlikePost(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<LikeMutationResponse>> {
    const data = await this.engagementService.unlikePost(user, id);
    return createSuccessResponse(data);
  }

  @Post('posts/:id/bookmark')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(...ENGAGE_ROLES)
  @RequirePermissions('content:engage')
  @HttpCode(HttpStatus.OK)
  async bookmarkPost(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<BookmarkMutationResponse>> {
    const data = await this.engagementService.bookmarkPost(user, id);
    return createSuccessResponse(data);
  }

  @Delete('posts/:id/bookmark')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(...ENGAGE_ROLES)
  @RequirePermissions('content:engage')
  @HttpCode(HttpStatus.OK)
  async unbookmarkPost(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<BookmarkMutationResponse>> {
    const data = await this.engagementService.unbookmarkPost(user, id);
    return createSuccessResponse(data);
  }

  @Get('saved')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  @RequireRoles(...ENGAGE_ROLES)
  @RequirePermissions('content:engage')
  async getSavedPosts(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Query() query: SavedQueryDto,
  ): Promise<ApiSuccessResponse<PublicFeedResponse>> {
    const data = await this.engagementService.getSavedPosts(user, query);
    return createSuccessResponse(data);
  }
}
