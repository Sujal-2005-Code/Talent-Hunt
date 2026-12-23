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
  CompetitionsJudgingService,
  type JudgeConflictDeclarationResponse,
} from './competitions-judging.service';
import { DeclareJudgeConflictDto } from './dto/declare-judge-conflict.dto';

@Controller('competitions/:slug/judging')
@UseGuards(SessionAuthGuard, RbacGuard)
@RequireRoles(UserRole.JUDGE)
@RequirePermissions('competition:view_assigned')
export class CompetitionsJudgingController {
  constructor(private readonly judgingService: CompetitionsJudgingService) {}

  @Post('conflicts')
  @UseGuards(OriginCsrfGuard)
  @HttpCode(HttpStatus.CREATED)
  async declareConflict(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
    @Body() dto: DeclareJudgeConflictDto,
  ): Promise<ApiSuccessResponse<{ conflict: JudgeConflictDeclarationResponse }>> {
    const data = await this.judgingService.declareConflict(user, slug, dto);
    return createSuccessResponse(data);
  }

  @Get('conflicts')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async listMyConflicts(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('slug') slug: string,
  ): Promise<ApiSuccessResponse<{ conflicts: JudgeConflictDeclarationResponse[] }>> {
    const data = await this.judgingService.listMyConflicts(user, slug);
    return createSuccessResponse(data);
  }
}
