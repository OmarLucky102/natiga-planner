import { Controller, Inject } from '@nestjs/common';
import { type Auth, CurrentAuth, Input, type InputOf, Route } from '../core/http.js';
import { Areas } from './areas.js';

@Controller()
export class AreasController {
  constructor(@Inject(Areas) private readonly areas: Areas) {}

  @Route('listAreas')
  list(@CurrentAuth() auth: Auth) {
    return this.areas.list(auth.user.id);
  }

  @Route('createArea')
  create(@Input() { body }: InputOf<'createArea'>, @CurrentAuth() auth: Auth) {
    return this.areas.create(auth.user.id, body);
  }

  @Route('updateArea')
  update(@Input() { params, body }: InputOf<'updateArea'>, @CurrentAuth() auth: Auth) {
    return this.areas.update(auth.user.id, params.id, body);
  }

  @Route('deleteArea')
  delete(@Input() { params }: InputOf<'deleteArea'>, @CurrentAuth() auth: Auth) {
    return this.areas.delete(auth.user.id, params.id);
  }
}
