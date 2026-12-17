import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { MediaCategory, UserRole } from '@prisma/client';
import { OriginCsrfGuard } from '../auth/origin-csrf.guard';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { type ApiSuccessResponse, createSuccessResponse } from '../common/dto/api-response';
import { CurrentUser, RequirePermissions, RequireRoles } from '../rbac/rbac.decorators';
import { RbacGuard } from '../rbac/rbac.guard';
import { AuthorizeMediaUploadDto } from './dto/authorize-media-upload.dto';
import { CompleteMediaUploadDto } from './dto/complete-media-upload.dto';
import { FailMediaUploadDto } from './dto/fail-media-upload.dto';
import { MediaService } from './media.service';

@Controller('media')
@UseGuards(SessionAuthGuard, RbacGuard)
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Get('capabilities')
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('profile:read_self')
  getCapabilities(): ApiSuccessResponse<ReturnType<MediaService['getCapabilities']>> {
    return createSuccessResponse(this.mediaService.getCapabilities());
  }

  @Get('my')
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('profile:read_self')
  async getMyAssets(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Query('category') category?: MediaCategory,
  ): Promise<ApiSuccessResponse<{ assets: Awaited<ReturnType<MediaService['getMyAssets']>> }>> {
    if (category && !(category in MediaCategory)) {
      throw new BadRequestException('Invalid media category filter.');
    }
    const assets = await this.mediaService.getMyAssets(user, category);
    return createSuccessResponse({ assets });
  }

  @Get(':id')
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('profile:read_self')
  async getAssetById(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ asset: Awaited<ReturnType<MediaService['getAssetById']>> }>> {
    const asset = await this.mediaService.getAssetById(user, id);
    return createSuccessResponse({ asset });
  }

  @Post('authorize')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('profile:manage_self')
  @HttpCode(HttpStatus.OK)
  async authorizeUpload(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Body() dto: AuthorizeMediaUploadDto,
  ): Promise<ApiSuccessResponse<Awaited<ReturnType<MediaService['authorizeUpload']>>>> {
    const result = await this.mediaService.authorizeUpload(user, dto);
    return createSuccessResponse(result);
  }

  @Post(':id/complete')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('profile:manage_self')
  @HttpCode(HttpStatus.OK)
  async completeUpload(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CompleteMediaUploadDto,
  ): Promise<ApiSuccessResponse<{ asset: Awaited<ReturnType<MediaService['completeUpload']>> }>> {
    const asset = await this.mediaService.completeUpload(user, id, dto);
    return createSuccessResponse({ asset });
  }

  @Post(':id/fail')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('profile:manage_self')
  @HttpCode(HttpStatus.OK)
  async markUploadFailed(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: FailMediaUploadDto,
  ): Promise<ApiSuccessResponse<Awaited<ReturnType<MediaService['markUploadFailed']>>>> {
    const result = await this.mediaService.markUploadFailed(user, id, dto.reason);
    return createSuccessResponse(result);
  }

  @Post('upload')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('profile:manage_self')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        files: 1,
        fileSize: 55 * 1024 * 1024,
      },
    }),
  )
  @HttpCode(HttpStatus.OK)
  async uploadMultipart(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Body('category') rawCategory: string | undefined,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<
    ApiSuccessResponse<{ asset: Awaited<ReturnType<MediaService['uploadMultipartAsset']>> }>
  > {
    const category = rawCategory?.trim() as MediaCategory | undefined;
    if (!category || !(category in MediaCategory)) {
      throw new BadRequestException('Please specify a valid media category.');
    }
    const asset = await this.mediaService.uploadMultipartAsset(user, category, file);
    return createSuccessResponse({ asset });
  }

  @Delete(':id')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('profile:manage_self')
  @HttpCode(HttpStatus.OK)
  async deleteAsset(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<Awaited<ReturnType<MediaService['deleteAsset']>>>> {
    const result = await this.mediaService.deleteAsset(user, id);
    return createSuccessResponse(result);
  }
}
