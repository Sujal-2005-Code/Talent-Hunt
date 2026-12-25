import {
  Body,
  Controller,
  Delete,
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
  type CompetitionTeamDetailResponse,
  type CompetitionTeamMemberResponse,
  CompetitionsTeamsService,
  type CompetitionTeamSummaryResponse,
  type TeamRegistrationResponse,
} from './competitions-teams.service';
import { CreateCompetitionTeamDto } from './dto/create-competition-team.dto';
import { InviteTeamMemberDto } from './dto/invite-team-member.dto';
import { TransferTeamLeadershipDto } from './dto/transfer-team-leadership.dto';
import { WithdrawCompetitionDto } from './dto/withdraw-competition.dto';

@Controller('competitions/:slug/teams')
@UseGuards(SessionAuthGuard, RbacGuard)
@RequireRoles(UserRole.TALENT)
@RequirePermissions('competition:participate')
export class CompetitionsTeamsController {
  constructor(private readonly teamsService: CompetitionsTeamsService) {}

  @Post()
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.CREATED)
  async createTeam(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Body() dto: CreateCompetitionTeamDto,
  ): Promise<ApiSuccessResponse<{ team: CompetitionTeamSummaryResponse }>> {
    const data = await this.teamsService.createTeam(user, slug, dto);
    return createSuccessResponse(data);
  }

  @Get(':teamId')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getTeamDetails(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Param('teamId') teamId: string,
  ): Promise<ApiSuccessResponse<CompetitionTeamDetailResponse>> {
    const data = await this.teamsService.getTeamDetails(user, slug, teamId);
    return createSuccessResponse(data);
  }

  @Post(':teamId/invites')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.CREATED)
  async inviteMember(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Param('teamId') teamId: string,
    @Body() dto: InviteTeamMemberDto,
  ): Promise<ApiSuccessResponse<{ member: CompetitionTeamMemberResponse }>> {
    const data = await this.teamsService.inviteMember(user, slug, teamId, dto);
    return createSuccessResponse(data);
  }

  @Post(':teamId/invites/accept')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async acceptInvite(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Param('teamId') teamId: string,
  ): Promise<
    ApiSuccessResponse<{
      member: CompetitionTeamMemberResponse;
      declinedCompetingInviteCount: number;
    }>
  > {
    const data = await this.teamsService.acceptInvite(user, slug, teamId);
    return createSuccessResponse(data);
  }

  @Post(':teamId/invites/decline')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async declineInvite(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Param('teamId') teamId: string,
  ): Promise<ApiSuccessResponse<{ member: CompetitionTeamMemberResponse }>> {
    const data = await this.teamsService.declineInvite(user, slug, teamId);
    return createSuccessResponse(data);
  }

  @Delete(':teamId/invites/:memberId')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async revokeInvite(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Param('teamId') teamId: string,
    @Param('memberId') memberId: string,
  ): Promise<ApiSuccessResponse<{ member: CompetitionTeamMemberResponse }>> {
    const data = await this.teamsService.revokeInvite(user, slug, teamId, memberId);
    return createSuccessResponse(data);
  }

  @Post(':teamId/register')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async registerTeam(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Param('teamId') teamId: string,
  ): Promise<
    ApiSuccessResponse<{
      team: CompetitionTeamSummaryResponse;
      registration: TeamRegistrationResponse;
    }>
  > {
    const data = await this.teamsService.registerTeam(user, slug, teamId);
    return createSuccessResponse(data);
  }

  @Post(':teamId/withdraw')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async withdrawTeam(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Param('teamId') teamId: string,
    @Body() dto: WithdrawCompetitionDto,
  ): Promise<
    ApiSuccessResponse<{
      team: CompetitionTeamSummaryResponse;
      registration: TeamRegistrationResponse;
    }>
  > {
    const data = await this.teamsService.withdrawTeam(user, slug, teamId, dto);
    return createSuccessResponse(data);
  }

  @Post(':teamId/leave')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async leaveTeam(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Param('teamId') teamId: string,
  ): Promise<ApiSuccessResponse<{ member: CompetitionTeamMemberResponse }>> {
    const data = await this.teamsService.leaveTeam(user, slug, teamId);
    return createSuccessResponse(data);
  }

  @Delete(':teamId/members/:userId')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async removeMember(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Param('teamId') teamId: string,
    @Param('userId') userId: string,
  ): Promise<ApiSuccessResponse<{ member: CompetitionTeamMemberResponse }>> {
    const data = await this.teamsService.removeMember(user, slug, teamId, userId);
    return createSuccessResponse(data);
  }

  @Post(':teamId/transfer-leadership')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.OK)
  async transferLeadership(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Param('teamId') teamId: string,
    @Body() dto: TransferTeamLeadershipDto,
  ): Promise<ApiSuccessResponse<{ team: CompetitionTeamSummaryResponse }>> {
    const data = await this.teamsService.transferLeadership(user, slug, teamId, dto);
    return createSuccessResponse(data);
  }
}
