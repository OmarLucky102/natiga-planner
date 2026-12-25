import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { expect, it, vi } from 'vitest';
import { AuthGuard } from './auth.guard.js';
import type { Sessions } from './sessions.js';
import { AccessTokens } from './tokens.js';

it('refuses a handler that was not bound to the contract', async () => {
  const sessions = { find: vi.fn() } as unknown as Sessions;
  const guard = new AuthGuard(new Reflector(), new AccessTokens(new JwtService()), sessions);
  class Forgotten { list() {} }
  const context = { getClass: () => Forgotten, getHandler: () => Forgotten.prototype.list } as unknown as ExecutionContext;
  await expect(guard.canActivate(context)).rejects.toThrow('Forgotten.list is not bound to the contract');
});
