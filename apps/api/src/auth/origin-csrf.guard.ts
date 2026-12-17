import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { EnvConfig } from '../config/env';

/**
 * Defense-in-depth CSRF protection for cookie-authenticated mutations.
 * Blocks explicit cross-site fetch metadata and mismatched browser Origin headers.
 */
@Injectable()
export class OriginCsrfGuard implements CanActivate {
  private readonly allowedOrigin: string;

  constructor(private readonly configService: ConfigService<EnvConfig, true>) {
    const configured = this.configService.get('FRONTEND_ORIGIN', { infer: true });
    this.allowedOrigin = new URL(configured).origin;
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();

    const fetchSite = request.headers['sec-fetch-site'];
    if (typeof fetchSite === 'string' && fetchSite.toLowerCase() === 'cross-site') {
      throw new ForbiddenException('Cross-site requests are not permitted.');
    }

    const originHeader = request.headers.origin;
    if (typeof originHeader === 'string' && originHeader.length > 0) {
      let requestOrigin: string;
      try {
        requestOrigin = new URL(originHeader).origin;
      } catch {
        throw new ForbiddenException('Invalid request origin.');
      }

      if (requestOrigin !== this.allowedOrigin) {
        throw new ForbiddenException('Invalid request origin.');
      }
    }

    return true;
  }
}
