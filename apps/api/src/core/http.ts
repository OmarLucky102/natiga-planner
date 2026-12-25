import { type RouteDef, type RouteName, type Routes, routes, type User } from '@life/contract';
import {
  applyDecorators, type CallHandler, createParamDecorator, type ExecutionContext, HttpCode, Inject, Injectable,
  type NestInterceptor, RequestMapping, RequestMethod, SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { map, type Observable } from 'rxjs';
import type { z } from 'zod';
import { ApiException } from './errors.js';

const ROUTE = 'life:route';

/** Binds a handler to an entry of the contract: method, path, status and whether it needs sign-in. */
export function Route(name: RouteName): MethodDecorator {
  const route: RouteDef = routes[name];
  return applyDecorators(
    RequestMapping({ path: route.path, method: RequestMethod[route.method] }),
    HttpCode(route.status),
    SetMetadata(ROUTE, name),
  );
}

export function routeOf(context: ExecutionContext, reflector: Reflector): RouteDef | undefined {
  const name = reflector.get<RouteName | undefined>(ROUTE, context.getHandler());
  return name && routes[name];
}

type Part<R, K extends string> = R extends Record<K, infer S extends z.ZodType> ? { [P in K]: z.output<S> } : unknown;
/** The validated request of a route: `{ params, query, body }`, only the parts it has. */
export type InputOf<K extends RouteName> = Part<Routes[K], 'params'> & Part<Routes[K], 'query'> & Part<Routes[K], 'body'>;

/** Injects the request validated by the contract. Type the parameter as `InputOf<'routeName'>`. */
export const Input = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const route: RouteDef = routes[Reflect.getMetadata(ROUTE, context.getHandler()) as RouteName];
  const request = context.switchToHttp().getRequest<Request>();
  const fields: Record<string, string> = {};
  const input: Record<string, unknown> = {};
  for (const part of ['params', 'query', 'body'] as const) {
    const schema = route[part];
    if (!schema) continue;
    const parsed = schema.safeParse(request[part] ?? {});
    if (parsed.success) input[part] = parsed.data;
    else for (const issue of parsed.error.issues) fields[issue.path.join('.') || part] ??= issue.message;
  }
  if (Object.keys(fields).length > 0) throw new ApiException('VALIDATION', 'Some values are not valid', fields);
  return input;
});

/** Loaded by the guard on every signed-in request, so an ended session stops working at once. */
export interface Auth {
  sessionId: string;
  user: User;
}
export type AuthedRequest = Request & { auth?: Auth };

/** Injects who is signed in. Only on routes that are not public. */
export const CurrentAuth = createParamDecorator((_: unknown, context: ExecutionContext): Auth => {
  const { auth } = context.switchToHttp().getRequest<AuthedRequest>();
  if (!auth) throw new ApiException('UNAUTHENTICATED', 'Sign in first');
  return auth;
});

/** Sends only what the contract names: extra columns are dropped, and a mismatch is an error here instead of in the web app. */
@Injectable()
export class ContractInterceptor implements NestInterceptor {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const schema = routeOf(context, this.reflector)?.response;
    if (!schema) return next.handle();
    return next.handle().pipe(map((value) => schema.parse(value)));
  }
}
