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
import { AchievementsService, type OwnedAchievementResponse } from './achievements.service';
import { CreateAchievementDto } from './dto/create-achievement.dto';
import { UpdateAchievementDto } from './dto/update-achievement.dto';
import { UpdateAchievementVisibilityDto } from './dto/update-achievement-visibility.dto';
import { VerifyAchievementDto } from './dto/verify-achievement.dto';

@Controller('achievements')
@UseGuards(SessionAuthGuard, RbacGuard)
export class AchievementsController {
  constructor(private readonly achievementsService: AchievementsService) {}

  @Get('me')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('achievement:manage_self')
  async getMyAchievements(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): Promise<ApiSuccessResponse<{ achievements: OwnedAchievementResponse[] }>> {
    const data = await this.achievementsService.getMyAchievements(user);
    return createSuccessResponse(data);
  }

  @Get('me/:id')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('achievement:manage_self')
  async getMyAchievementById(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ achievement: OwnedAchievementResponse }>> {
    const data = await this.achievementsService.getMyAchievementById(user, id);
    return createSuccessResponse(data);
  }

  @Post()
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('achievement:manage_self')
  @HttpCode(HttpStatus.CREATED)
  async createAchievement(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Body() dto: CreateAchievementDto,
  ): Promise<ApiSuccessResponse<{ achievement: OwnedAchievementResponse }>> {
    const data = await this.achievementsService.createAchievement(user, dto);
    return createSuccessResponse(data);
  }

  @Patch(':id/visibility')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('achievement:manage_self')
  @HttpCode(HttpStatus.OK)
  async updateVisibility(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateAchievementVisibilityDto,
  ): Promise<ApiSuccessResponse<{ achievement: OwnedAchievementResponse }>> {
    const data = await this.achievementsService.updateVisibility(user, id, dto);
    return createSuccessResponse(data);
  }

  @Patch(':id')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('achievement:manage_self')
  @HttpCode(HttpStatus.OK)
  async updateAchievement(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateAchievementDto,
  ): Promise<ApiSuccessResponse<{ achievement: OwnedAchievementResponse }>> {
    const data = await this.achievementsService.updateAchievement(user, id, dto);
    return createSuccessResponse(data);
  }

  @Delete(':id')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('achievement:manage_self')
  @HttpCode(HttpStatus.OK)
  async deleteAchievement(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ deleted: true; id: string; mediaDeleted: boolean }>> {
    const data = await this.achievementsService.deleteAchievement(user, id);
    return createSuccessResponse(data);
  }

  @Post(':id/submit-verification')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('achievement:manage_self')
  @HttpCode(HttpStatus.OK)
  async submitForVerification(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ achievement: OwnedAchievementResponse }>> {
    const data = await this.achievementsService.submitForVerification(user, id);
    return createSuccessResponse(data);
  }

  @Post(':id/verify')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.MODERATOR, UserRole.ADMIN, UserRole.SUPER_ADMIN)
  @RequirePermissions('achievement:verify')
  @HttpCode(HttpStatus.OK)
  async verifyAchievement(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: VerifyAchievementDto,
  ): Promise<ApiSuccessResponse<{ achievement: OwnedAchievementResponse }>> {
    const data = await this.achievementsService.verifyAchievement(user, id, dto);
    return createSuccessResponse(data);
  }
}
