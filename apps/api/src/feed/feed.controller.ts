import { Controller, Get, Header, Optional, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { extractCookieValue } from '../auth/cookie.utils';
import { SessionService } from '../auth/session.service';
import { type ApiSuccessResponse, createSuccessResponse } from '../common/dto/api-response';
import { FeedQueryDto } from './dto/feed-query.dto';
import { FeedService, type PublicFeedCategoryItem, type PublicFeedResponse } from './feed.service';

@Controller('feed')
export class FeedController {
  constructor(
    private readonly feedService: FeedService,
    @Optional() private readonly sessionService?: SessionService,
  ) {}

  @Get('categories')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getCategories(): Promise<ApiSuccessResponse<{ categories: PublicFeedCategoryItem[] }>> {
    const data = await this.feedService.getActiveCategories();
    return createSuccessResponse(data);
  }

  @Get()
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getFeed(
    @Query() query: FeedQueryDto,
    @Req() request?: Request,
  ): Promise<ApiSuccessResponse<PublicFeedResponse>> {
    const viewerUserId = await this.resolveOptionalViewerUserId(request);
    const data = await this.feedService.getDiscoverFeed(query, viewerUserId);
    return createSuccessResponse(data);
  }

  private async resolveOptionalViewerUserId(request?: Request): Promise<string | null> {
    if (!request || !this.sessionService) {
      return null;
    }

    try {
      const cookieConfig = this.sessionService.getCookieConfig();
      const rawToken = extractCookieValue(request.headers.cookie, cookieConfig.cookieName);
      if (!rawToken) {
        return null;
      }

      const authenticatedUser = await this.sessionService.validateSession(rawToken);
      return authenticatedUser?.id ?? null;
    } catch {
      return null;
    }
  }
}
