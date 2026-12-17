import {
  Body,
  Controller,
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
import {
  type BadgeCatalogItemResponse,
  BadgesService,
  type EarnedBadgeResponse,
} from './badges.service';
import { AwardBadgeDto } from './dto/award-badge.dto';
import { RevokeBadgeDto } from './dto/revoke-badge.dto';

@Controller('badges')
export class BadgesController {
  constructor(private readonly badgesService: BadgesService) {}

  @Get()
  async listAvailableBadges(): Promise<ApiSuccessResponse<{ badges: BadgeCatalogItemResponse[] }>> {
    const data = await this.badgesService.listAvailableBadges();
    return createSuccessResponse(data);
  }

  @Get('me')
  @UseGuards(SessionAuthGuard, RbacGuard)
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  @RequirePermissions('profile:read_self')
  async getMyEarnedBadges(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): Promise<ApiSuccessResponse<{ badges: EarnedBadgeResponse[] }>> {
    const data = await this.badgesService.getMyEarnedBadges(user);
    return createSuccessResponse(data);
  }

  @Post('award')
  @UseGuards(SessionAuthGuard, RbacGuard, OriginCsrfGuard)
  @RequireRoles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  @RequirePermissions('badge:issue')
  @HttpCode(HttpStatus.CREATED)
  async awardBadge(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Body() dto: AwardBadgeDto,
  ): Promise<ApiSuccessResponse<{ award: EarnedBadgeResponse }>> {
    const data = await this.badgesService.awardBadge(user, dto);
    return createSuccessResponse(data);
  }

  @Patch('awards/:awardId/revoke')
  @UseGuards(SessionAuthGuard, RbacGuard, OriginCsrfGuard)
  @RequireRoles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  @RequirePermissions('badge:issue')
  @HttpCode(HttpStatus.OK)
  async revokeBadgeAward(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('awardId') awardId: string,
    @Body() dto: RevokeBadgeDto,
  ): Promise<ApiSuccessResponse<{ award: EarnedBadgeResponse }>> {
    const data = await this.badgesService.revokeBadgeAward(user, awardId, dto);
    return createSuccessResponse(data);
  }
}
