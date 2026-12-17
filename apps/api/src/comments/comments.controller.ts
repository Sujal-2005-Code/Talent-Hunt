import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  Patch,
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
import {
  CommentsService,
  type PublicPostComment,
  type PublicPostCommentsResponse,
} from './comments.service';
import { CommentsQueryDto } from './dto/comments-query.dto';
import { CreateCommentDto } from './dto/create-comment.dto';
import { DeleteCommentDto } from './dto/delete-comment.dto';
import { UpdateCommentDto } from './dto/update-comment.dto';

const ENGAGE_ROLES = [
  UserRole.TALENT,
  UserRole.RECRUITER,
  UserRole.JUDGE,
  UserRole.MODERATOR,
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
] as const;

@Controller('posts/:id/comments')
export class CommentsController {
  constructor(
    private readonly commentsService: CommentsService,
    @Optional() private readonly sessionService?: SessionService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listComments(
    @Param('id') postId: string,
    @Query() query: CommentsQueryDto,
    @Req() request?: Request,
  ): Promise<ApiSuccessResponse<PublicPostCommentsResponse>> {
    const viewerUser = await this.resolveOptionalViewer(request);
    const data = await this.commentsService.listPostComments(postId, query, viewerUser);
    return createSuccessResponse(data);
  }

  @Post()
  @UseGuards(SessionAuthGuard, RbacGuard, OriginCsrfGuard)
  @RequireRoles(...ENGAGE_ROLES)
  @RequirePermissions('content:engage')
  @HttpCode(HttpStatus.CREATED)
  async createComment(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') postId: string,
    @Body() dto: CreateCommentDto,
    @Req() request?: Request,
  ): Promise<ApiSuccessResponse<{ comment: PublicPostComment; commentCount: number }>> {
    const data = await this.commentsService.createComment(user, postId, dto, request?.ip);
    return createSuccessResponse(data);
  }

  @Patch(':commentId')
  @UseGuards(SessionAuthGuard, RbacGuard, OriginCsrfGuard)
  @RequireRoles(...ENGAGE_ROLES)
  @RequirePermissions('content:engage')
  @HttpCode(HttpStatus.OK)
  async updateComment(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') postId: string,
    @Param('commentId') commentId: string,
    @Body() dto: UpdateCommentDto,
  ): Promise<ApiSuccessResponse<{ comment: PublicPostComment }>> {
    const data = await this.commentsService.updateComment(user, postId, commentId, dto);
    return createSuccessResponse(data);
  }

  @Delete(':commentId')
  @UseGuards(SessionAuthGuard, RbacGuard, OriginCsrfGuard)
  @RequireRoles(...ENGAGE_ROLES)
  @RequirePermissions('content:engage')
  @HttpCode(HttpStatus.OK)
  async deleteComment(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') postId: string,
    @Param('commentId') commentId: string,
    @Body() dto?: DeleteCommentDto,
  ): Promise<ApiSuccessResponse<{ deleted: true; commentId: string; commentCount: number }>> {
    const data = await this.commentsService.deleteComment(user, postId, commentId, dto);
    return createSuccessResponse(data);
  }

  private async resolveOptionalViewer(request?: Request): Promise<SessionAuthenticatedUser | null> {
    if (!request || !this.sessionService) {
      return null;
    }

    try {
      const cookieConfig = this.sessionService.getCookieConfig();
      const rawToken = extractCookieValue(request.headers.cookie, cookieConfig.cookieName);
      if (!rawToken) {
        return null;
      }

      return await this.sessionService.validateSession(rawToken);
    } catch {
      return null;
    }
  }
}
