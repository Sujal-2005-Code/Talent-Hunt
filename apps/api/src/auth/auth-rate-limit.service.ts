import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../config/env';

type RateLimitAction = 'register' | 'verify_email_request' | 'password_reset_request';

@Injectable()
export class AuthRateLimitService {
  private readonly buckets = new Map<string, number[]>();

  constructor(private readonly configService: ConfigService<EnvConfig, true>) {}

  reset(): void {
    this.buckets.clear();
  }

  enforceEmailActionLimit(action: RateLimitAction, email: string, clientIp?: string): void {
    const maxRequests = this.configService.get('AUTH_RATE_LIMIT_MAX_REQUESTS', { infer: true });
    const windowSeconds = this.configService.get('AUTH_RATE_LIMIT_WINDOW_SECONDS', {
      infer: true,
    });
    const windowMs = windowSeconds * 1000;
    const now = Date.now();

    this.consumeBucket(`${action}:email:${email}`, maxRequests, windowMs, now);

    if (clientIp && clientIp.trim().length > 0) {
      // Allow slightly higher limit per shared IP while guarding abusive IP floods.
      this.consumeBucket(`${action}:ip:${clientIp.trim()}`, maxRequests * 3, windowMs, now);
    }
  }

  enforceUserActionLimit(
    action: string,
    userId: string,
    maxRequests = 15,
    windowSeconds = 60,
    clientIp?: string,
  ): void {
    const windowMs = windowSeconds * 1000;
    const now = Date.now();

    this.consumeBucket(`${action}:user:${userId}`, maxRequests, windowMs, now);

    if (clientIp && clientIp.trim().length > 0) {
      this.consumeBucket(`${action}:ip:${clientIp.trim()}`, maxRequests * 3, windowMs, now);
    }
  }

  private consumeBucket(key: string, maxRequests: number, windowMs: number, now: number): void {
    const cutoff = now - windowMs;
    const existing = this.buckets.get(key) ?? [];
    const recent = existing.filter((timestamp) => timestamp > cutoff);

    if (recent.length >= maxRequests) {
      this.buckets.set(key, recent);
      throw new HttpException(
        'Too many requests. Please wait before trying again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    recent.push(now);
    this.buckets.set(key, recent);
  }
}
