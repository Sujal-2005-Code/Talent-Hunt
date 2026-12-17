import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import { OriginCsrfGuard } from '../auth/origin-csrf.guard';
import { type SessionAuthenticatedUser } from '../auth/session.service';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { type ApiSuccessResponse, createSuccessResponse } from '../common/dto/api-response';
import { CurrentUser, RequirePermissions, RequireRoles } from '../rbac/rbac.decorators';
import { RbacGuard } from '../rbac/rbac.guard';
import { CompleteOnboardingDto } from './dto/complete-onboarding.dto';
import { UpdateCommonProfileDto } from './dto/update-common-profile.dto';
import { UpdateRecruiterProfileDto } from './dto/update-recruiter-profile.dto';
import { UpdateTalentProfileDto } from './dto/update-talent-profile.dto';
import { OnboardingService } from './onboarding.service';

@Controller('onboarding')
@UseGuards(SessionAuthGuard)
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  @Get('catalog')
  async getCatalog(): Promise<
    ApiSuccessResponse<Awaited<ReturnType<OnboardingService['getCatalog']>>>
  > {
    const catalog = await this.onboardingService.getCatalog();
    return createSuccessResponse(catalog);
  }

  @Get('status')
  async getStatus(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): Promise<ApiSuccessResponse<Awaited<ReturnType<OnboardingService['getStatus']>>>> {
    const status = await this.onboardingService.getStatus(user);
    return createSuccessResponse(status);
  }

  @Get('profile')
  async getProfile(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): Promise<ApiSuccessResponse<Awaited<ReturnType<OnboardingService['getProfile']>>>> {
    const profile = await this.onboardingService.getProfile(user);
    return createSuccessResponse(profile);
  }

  @Put('profile')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async updateCommonProfile(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Body() dto: UpdateCommonProfileDto,
  ): Promise<ApiSuccessResponse<Awaited<ReturnType<OnboardingService['updateCommonProfile']>>>> {
    const updated = await this.onboardingService.updateCommonProfile(user, dto);
    return createSuccessResponse(updated);
  }

  @Put('talent')
  @UseGuards(OriginCsrfGuard, RbacGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('profile:manage_self')
  @HttpCode(HttpStatus.OK)
  async updateTalentProfile(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Body() dto: UpdateTalentProfileDto,
  ): Promise<ApiSuccessResponse<Awaited<ReturnType<OnboardingService['updateTalentProfile']>>>> {
    const updated = await this.onboardingService.updateTalentProfile(user, dto);
    return createSuccessResponse(updated);
  }

  @Put('recruiter')
  @UseGuards(OriginCsrfGuard, RbacGuard)
  @RequireRoles(UserRole.RECRUITER)
  @RequirePermissions('recruiter:manage_org')
  @HttpCode(HttpStatus.OK)
  async updateRecruiterProfile(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Body() dto: UpdateRecruiterProfileDto,
  ): Promise<ApiSuccessResponse<Awaited<ReturnType<OnboardingService['updateRecruiterProfile']>>>> {
    const updated = await this.onboardingService.updateRecruiterProfile(user, dto);
    return createSuccessResponse(updated);
  }

  @Post('complete')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async completeOnboarding(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Body() dto: CompleteOnboardingDto,
  ): Promise<ApiSuccessResponse<Awaited<ReturnType<OnboardingService['completeOnboarding']>>>> {
    const status = await this.onboardingService.completeOnboarding(user, dto);
    return createSuccessResponse(status);
  }

  @Post('avatar')
  @UseGuards(OriginCsrfGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        files: 1,
        fileSize: 10 * 1024 * 1024,
      },
    }),
  )
  @HttpCode(HttpStatus.OK)
  async uploadAvatar(
    @CurrentUser() user: SessionAuthenticatedUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<ApiSuccessResponse<Awaited<ReturnType<OnboardingService['uploadAvatar']>>>> {
    const result = await this.onboardingService.uploadAvatar(user, file);
    return createSuccessResponse(result);
  }
}
