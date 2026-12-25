import { Controller, Inject } from '@nestjs/common';
import { type Auth, CurrentAuth, Input, type InputOf, Route } from '../core/http.js';
import { Accounts } from './accounts.js';

@Controller()
export class MeController {
  constructor(@Inject(Accounts) private readonly accounts: Accounts) {}

  @Route('me')
  me(@CurrentAuth() auth: Auth) {
    return auth.user;
  }

  @Route('updateMe')
  updateMe(@Input() { body }: InputOf<'updateMe'>, @CurrentAuth() auth: Auth) {
    return this.accounts.update(auth.user.id, body);
  }

  @Route('changePassword')
  async changePassword(@Input() { body }: InputOf<'changePassword'>, @CurrentAuth() auth: Auth) {
    await this.accounts.changePassword(auth, body);
  }
}
