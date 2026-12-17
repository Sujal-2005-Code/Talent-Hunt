import * as crypto from 'node:crypto';

export function generateSecureToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashTokenSha256(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}
