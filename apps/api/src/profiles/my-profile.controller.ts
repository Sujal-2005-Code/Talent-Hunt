import { Body, Controller, Get, Header, Patch, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { OriginCsrfGuard } from '../auth/origin-csrf.guard';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { type ApiSuccessResponse, createSuccessResponse } from '../common/dto/api-response';
import { CurrentUser, RequirePermissions, RequireRoles } from '../rbac/rbac.decorators';
import { RbacGuard } from '../rbac/rbac.guard';
import { UpdateMyProfileDto } from './dto/update-my-profile.dto';
import { type MyProfileResponse, MyProfileService } from './my-profile.service';

@Controller('profiles')
@UseGuards(SessionAuthGuard, RbacGuard)
export class MyProfileController {
  constructor(private readonly myProfileService: MyProfileService) {}

  @Get('me')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('profile:read_self')
  async getMyProfile(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): Promise<ApiSuccessResponse<MyProfileResponse>> {
    const data = await this.myProfileService.getMyProfile(user);
    return createSuccessResponse(data);
  }

  @Patch('me')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('profile:manage_self')
  async updateMyProfile(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Body() dto: UpdateMyProfileDto,
  ): Promise<ApiSuccessResponse<MyProfileResponse>> {
    const data = await this.myProfileService.updateMyProfile(user, dto);
    return createSuccessResponse(data);
  }
}
