import { Controller, Inject, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiException } from '../core/errors.js';
import { Input, type InputOf, Route } from '../core/http.js';
import { Accounts } from './accounts.js';
import { clientAddress } from './attempts.js';
import { ACCESS_COOKIE, AuthCookies, readCookie, REFRESH_COOKIE } from './cookies.js';
import { parseRefreshToken, Sessions } from './sessions.js';
import { AccessTokens } from './tokens.js';

@Controller()
export class AuthController {
  constructor(
    @Inject(Accounts) private readonly accounts: Accounts,
    @Inject(Sessions) private readonly sessions: Sessions,
    @Inject(AccessTokens) private readonly tokens: AccessTokens,
    @Inject(AuthCookies) private readonly cookies: AuthCookies,
  ) {}

  @Route('authStatus')
  authStatus() {
    return this.accounts.status();
  }

  @Route('register')
  async register(@Input() { body }: InputOf<'register'>, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const signedIn = await this.accounts.register(body, clientAddress(request.ip));
    await this.cookies.set(response, signedIn);
    return signedIn.user;
  }

  @Route('login')
  async login(@Input() { body }: InputOf<'login'>, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const signedIn = await this.accounts.login(body, clientAddress(request.ip));
    await this.cookies.set(response, signedIn);
    return signedIn.user;
  }

  @Route('refresh')
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const token = readCookie(request, REFRESH_COOKIE);
    const signedIn = token && (await this.sessions.refresh(token));
    if (!signedIn) throw new ApiException('UNAUTHENTICATED', 'Sign in again');
    await this.cookies.set(response, signedIn);
    return signedIn.user;
  }

  @Route('logout')
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    // Before anything that can fail, so that this browser is signed out in any case.
    this.cookies.clear(response);
    const refreshToken = readCookie(request, REFRESH_COOKIE);
    // The secret is not checked: a wrong one ends the session in `refresh` too.
    const ended = refreshToken ? parseRefreshToken(refreshToken) : await this.tokens.verify(readCookie(request, ACCESS_COOKIE));
    if (ended) await this.sessions.end(ended.sessionId);
  }
}
