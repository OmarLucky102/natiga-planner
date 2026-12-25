import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { CONFIG, type Config } from '../core/config.js';
import { ApiException } from '../core/errors.js';

/** Refuses changes sent by a page of another site. */
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const origin = request.get('origin');
    if (request.method === 'GET' || origin === undefined || this.config.allowedOrigins.includes(origin)) return true;
    // `request.host` is x-forwarded-host where the proxy in front sets it. A page elsewhere cannot send that header.
    const originHost = URL.parse(origin)?.host;
    if (originHost && originHost === request.host) return true;
    throw new ApiException('FORBIDDEN_ORIGIN', 'This change came from another site');
  }
}
