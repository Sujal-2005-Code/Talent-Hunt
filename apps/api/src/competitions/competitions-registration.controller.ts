import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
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
  CompetitionsRegistrationService,
  type IndividualRegistrationResponse,
  type MyRegistrationsResponse,
} from './competitions-registration.service';
import { WithdrawCompetitionDto } from './dto/withdraw-competition.dto';

@Controller('competitions')
@UseGuards(SessionAuthGuard, RbacGuard)
@RequireRoles(UserRole.TALENT)
@RequirePermissions('competition:participate')
export class CompetitionsRegistrationController {
  constructor(private readonly registrationService: CompetitionsRegistrationService) {}

  @Get('me/registrations')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getMyRegistrations(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): Promise<ApiSuccessResponse<MyRegistrationsResponse>> {
    const data = await this.registrationService.getMyRegistrations(user);
    return createSuccessResponse(data);
  }

  @Post(':slug/register')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.CREATED)
  async registerIndividual(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
  ): Promise<ApiSuccessResponse<{ registration: IndividualRegistrationResponse }>> {
    const data = await this.registrationService.registerIndividual(user, slug);
    return createSuccessResponse(data);
  }

  @Post(':slug/withdraw')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async withdrawIndividual(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Body() dto: WithdrawCompetitionDto,
  ): Promise<ApiSuccessResponse<{ registration: IndividualRegistrationResponse }>> {
    const data = await this.registrationService.withdrawIndividual(user, slug, dto);
    return createSuccessResponse(data);
  }
}
