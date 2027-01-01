import { Controller, Inject } from '@nestjs/common';
import { type Auth, CurrentAuth, Input, type InputOf, Route } from '../core/http.js';
import { Brains } from './brain.js';
import { Ideas } from './ideas.js';

@Controller()
export class IdeasController {
  constructor(
    @Inject(Ideas) private readonly ideas: Ideas,
    @Inject(Brains) private readonly brains: Brains,
  ) {}

  @Route('listIdeas')
  list(@Input() { query }: InputOf<'listIdeas'>, @CurrentAuth() auth: Auth) {
    return this.ideas.list(auth.user.id, query);
  }

  @Route('createIdea')
  create(@Input() { body }: InputOf<'createIdea'>, @CurrentAuth() auth: Auth) {
    return this.ideas.create(auth.user, body);
  }

  @Route('getIdea')
  one(@Input() { params }: InputOf<'getIdea'>, @CurrentAuth() auth: Auth) {
    return this.ideas.one(auth.user.id, params.id);
  }

  @Route('updateIdea')
  update(@Input() { params, body }: InputOf<'updateIdea'>, @CurrentAuth() auth: Auth) {
    return this.ideas.update(auth.user.id, params.id, body);
  }

  @Route('deleteIdea')
  delete(@Input() { params }: InputOf<'deleteIdea'>, @CurrentAuth() auth: Auth) {
    return this.ideas.delete(auth.user.id, params.id);
  }

  @Route('brain')
  brain(@CurrentAuth() auth: Auth) {
    return this.brains.read(auth.user);
  }
}
