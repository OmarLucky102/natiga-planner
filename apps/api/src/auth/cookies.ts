import { Inject, Injectable } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { CONFIG, type Config } from '../core/config.js';
import type { SignedIn } from './sessions.js';
import { ACCESS_TOKEN_MS, AccessTokens } from './tokens.js';

export const ACCESS_COOKIE = 'lm_access';
export const REFRESH_COOKIE = 'lm_refresh';

/** cookie-parser turns a value that starts with `j:` into an object, so the type has to be checked. */
export function readCookie(request: Request, name: string): string | undefined {
  const value: unknown = (request.cookies as Record<string, unknown> | undefined)?.[name];
  return typeof value === 'string' ? value : undefined;
}

@Injectable()
export class AuthCookies {
  private readonly access: CookieOptions;
  private readonly refresh: CookieOptions;

  constructor(
    @Inject(CONFIG) config: Config,
    @Inject(AccessTokens) private readonly tokens: AccessTokens,
  ) {
    const shared = { httpOnly: true, sameSite: 'strict', secure: config.production } as const;
    this.access = { ...shared, path: '/api' };
    this.refresh = { ...shared, path: '/api/auth' };
  }

  async set(response: Response, { user, sessionId, refreshToken, expiresAt }: SignedIn): Promise<void> {
    response.cookie(ACCESS_COOKIE, await this.tokens.sign({ userId: user.id, sessionId }), { ...this.access, maxAge: ACCESS_TOKEN_MS });
    response.cookie(REFRESH_COOKIE, refreshToken, { ...this.refresh, expires: expiresAt });
  }

  clear(response: Response): void {
    response.clearCookie(ACCESS_COOKIE, this.access);
    response.clearCookie(REFRESH_COOKIE, this.refresh);
  }
}
