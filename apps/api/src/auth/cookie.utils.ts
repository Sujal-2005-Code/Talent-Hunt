import type { CookieOptions } from 'express';

export interface SessionCookieConfig {
  cookieName: string;
  cookieDomain?: string;
  sameSite: 'lax' | 'strict' | 'none';
  ttlSeconds: number;
  isProduction: boolean;
}

export function extractCookieValue(
  cookieHeader: string | undefined,
  cookieName: string,
): string | null {
  if (!cookieHeader || !cookieName) {
    return null;
  }

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const separatorIndex = pair.indexOf('=');
    if (separatorIndex === -1) {
      continue;
    }
    const name = pair.slice(0, separatorIndex).trim();
    if (name !== cookieName) {
      continue;
    }
    const rawValue = pair.slice(separatorIndex + 1).trim();
    if (!rawValue) {
      return null;
    }
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return null;
    }
  }

  return null;
}

export function buildSessionCookieOptions(
  config: SessionCookieConfig,
  expiresAt: Date,
): CookieOptions {
  return {
    httpOnly: true,
    secure: config.isProduction || config.sameSite === 'none',
    sameSite: config.sameSite,
    path: '/',
    maxAge: config.ttlSeconds * 1000,
    expires: expiresAt,
    ...(config.cookieDomain ? { domain: config.cookieDomain } : {}),
  };
}

export function buildClearCookieOptions(config: SessionCookieConfig): CookieOptions {
  return {
    httpOnly: true,
    secure: config.isProduction || config.sameSite === 'none',
    sameSite: config.sameSite,
    path: '/',
    ...(config.cookieDomain ? { domain: config.cookieDomain } : {}),
  };
}
