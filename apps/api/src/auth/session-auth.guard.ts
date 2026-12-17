import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Response } from 'express';
import { buildClearCookieOptions, extractCookieValue } from './cookie.utils';
import { SessionService } from './session.service';
import type { AuthenticatedRequest } from '../rbac/rbac.decorators';

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(private readonly sessionService: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest>();
    const response = http.getResponse<Response>();

    const cookieConfig = this.sessionService.getCookieConfig();
    const rawToken = extractCookieValue(request.headers.cookie, cookieConfig.cookieName);

    if (!rawToken) {
      throw new UnauthorizedException('Authentication required.');
    }

    const authenticatedUser = await this.sessionService.validateSession(rawToken);
    if (!authenticatedUser) {
      response.clearCookie(cookieConfig.cookieName, buildClearCookieOptions(cookieConfig));
      throw new UnauthorizedException('Session is invalid or expired.');
    }

    request.authUser = authenticatedUser;
    return true;
  }
}
