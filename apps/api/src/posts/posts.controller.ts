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
import { CreatePostDto } from './dto/create-post.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import { type OwnedPostResponse, PostsService } from './posts.service';

@Controller('posts')
@UseGuards(SessionAuthGuard, RbacGuard)
export class PostsController {
  constructor(private readonly postsService: PostsService) {}

  @Get('me')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('content:publish_self')
  async getMyPosts(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): Promise<ApiSuccessResponse<{ posts: OwnedPostResponse[] }>> {
    const data = await this.postsService.getMyPosts(user);
    return createSuccessResponse(data);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('content:publish_self')
  async getMyPostById(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ post: OwnedPostResponse }>> {
    const data = await this.postsService.getMyPostById(user, id);
    return createSuccessResponse(data);
  }

  @Post()
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('content:publish_self')
  @HttpCode(HttpStatus.CREATED)
  async createPost(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Body() dto: CreatePostDto,
  ): Promise<ApiSuccessResponse<{ post: OwnedPostResponse }>> {
    const data = await this.postsService.createPost(user, dto);
    return createSuccessResponse(data);
  }

  @Patch(':id')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('content:publish_self')
  @HttpCode(HttpStatus.OK)
  async updatePost(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdatePostDto,
  ): Promise<ApiSuccessResponse<{ post: OwnedPostResponse }>> {
    const data = await this.postsService.updatePost(user, id, dto);
    return createSuccessResponse(data);
  }

  @Delete(':id')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('content:publish_self')
  @HttpCode(HttpStatus.OK)
  async deletePost(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ deleted: true; id: string; deletedMediaAssetIds: string[] }>> {
    const data = await this.postsService.deletePost(user, id);
    return createSuccessResponse(data);
  }
}
