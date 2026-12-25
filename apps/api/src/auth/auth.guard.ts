import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiException } from '../core/errors.js';
import { type AuthedRequest, routeOf } from '../core/http.js';
import { ACCESS_COOKIE, readCookie } from './cookies.js';
import { Sessions } from './sessions.js';
import { AccessTokens } from './tokens.js';

/** Everything needs sign-in unless its contract entry says `public`. Addresses without a handler never get here: they are 404. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AccessTokens) private readonly tokens: AccessTokens,
    @Inject(Sessions) private readonly sessions: Sessions,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const route = routeOf(context, this.reflector);
    if (!route) throw new Error(`${context.getClass().name}.${context.getHandler().name} is not bound to the contract with @Route`);
    if (route.public) return true;
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const claims = await this.tokens.verify(readCookie(request, ACCESS_COOKIE));
    request.auth = claims && (await this.sessions.find(claims));
    if (!request.auth) throw new ApiException('UNAUTHENTICATED', 'Sign in first');
    return true;
  }
}
