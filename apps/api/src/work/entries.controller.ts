import { Controller, Inject } from '@nestjs/common';
import { type Auth, CurrentAuth, Input, type InputOf, Route } from '../core/http.js';
import { Entries } from './entries.js';

@Controller()
export class EntriesController {
  constructor(@Inject(Entries) private readonly entries: Entries) {}

  @Route('createEntry')
  create(@Input() { params, body }: InputOf<'createEntry'>, @CurrentAuth() auth: Auth) {
    return this.entries.create(auth.user.id, params.id, body);
  }

  @Route('updateEntry')
  update(@Input() { params, body }: InputOf<'updateEntry'>, @CurrentAuth() auth: Auth) {
    return this.entries.update(auth.user.id, params.id, body);
  }

  @Route('deleteEntry')
  delete(@Input() { params }: InputOf<'deleteEntry'>, @CurrentAuth() auth: Auth) {
    return this.entries.delete(auth.user.id, params.id);
  }
}
