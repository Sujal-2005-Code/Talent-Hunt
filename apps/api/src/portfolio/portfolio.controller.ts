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
import { CreatePortfolioItemDto } from './dto/create-portfolio-item.dto';
import { ReorderPortfolioItemsDto } from './dto/reorder-portfolio-items.dto';
import { UpdatePortfolioItemDto } from './dto/update-portfolio-item.dto';
import { type OwnedPortfolioItemResponse, PortfolioService } from './portfolio.service';

@Controller('portfolio')
@UseGuards(SessionAuthGuard, RbacGuard)
export class PortfolioController {
  constructor(private readonly portfolioService: PortfolioService) {}

  @Get('me')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('portfolio:manage_self')
  async getMyPortfolio(
    @CurrentUser() user: SessionAuthenticatedUser,
  ): Promise<ApiSuccessResponse<{ items: OwnedPortfolioItemResponse[] }>> {
    const data = await this.portfolioService.getMyPortfolio(user);
    return createSuccessResponse(data);
  }

  @Get('me/:id')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('portfolio:manage_self')
  async getMyPortfolioItem(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ item: OwnedPortfolioItemResponse }>> {
    const data = await this.portfolioService.getMyPortfolioItem(user, id);
    return createSuccessResponse(data);
  }

  @Post()
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('portfolio:manage_self')
  @HttpCode(HttpStatus.CREATED)
  async createItem(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Body() dto: CreatePortfolioItemDto,
  ): Promise<ApiSuccessResponse<{ item: OwnedPortfolioItemResponse }>> {
    const data = await this.portfolioService.createItem(user, dto);
    return createSuccessResponse(data);
  }

  @Patch('reorder')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('portfolio:manage_self')
  @HttpCode(HttpStatus.OK)
  async reorderItems(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Body() dto: ReorderPortfolioItemsDto,
  ): Promise<ApiSuccessResponse<{ items: OwnedPortfolioItemResponse[] }>> {
    const data = await this.portfolioService.reorderItems(user, dto);
    return createSuccessResponse(data);
  }

  @Patch(':id')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('portfolio:manage_self')
  @HttpCode(HttpStatus.OK)
  async updateItem(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdatePortfolioItemDto,
  ): Promise<ApiSuccessResponse<{ item: OwnedPortfolioItemResponse }>> {
    const data = await this.portfolioService.updateItem(user, id, dto);
    return createSuccessResponse(data);
  }

  @Delete(':id')
  @UseGuards(OriginCsrfGuard)
  @RequireRoles(UserRole.TALENT)
  @RequirePermissions('portfolio:manage_self')
  @HttpCode(HttpStatus.OK)
  async deleteItem(
    @CurrentUser() user: SessionAuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ApiSuccessResponse<{ deleted: true; id: string; mediaDeleted: boolean }>> {
    const data = await this.portfolioService.deleteItem(user, id);
    return createSuccessResponse(data);
  }
}
