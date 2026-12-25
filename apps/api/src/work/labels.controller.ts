import { Controller, Inject } from '@nestjs/common';
import { type Auth, CurrentAuth, Input, type InputOf, Route } from '../core/http.js';
import { Labels } from './labels.js';

@Controller()
export class LabelsController {
  constructor(@Inject(Labels) private readonly labels: Labels) {}

  @Route('listLabels')
  list(@CurrentAuth() auth: Auth) {
    return this.labels.list(auth.user.id);
  }

  @Route('createLabel')
  create(@Input() { body }: InputOf<'createLabel'>, @CurrentAuth() auth: Auth) {
    return this.labels.create(auth.user.id, body);
  }

  @Route('updateLabel')
  update(@Input() { params, body }: InputOf<'updateLabel'>, @CurrentAuth() auth: Auth) {
    return this.labels.update(auth.user.id, params.id, body);
  }

  @Route('deleteLabel')
  delete(@Input() { params }: InputOf<'deleteLabel'>, @CurrentAuth() auth: Auth) {
    return this.labels.delete(auth.user.id, params.id);
  }
}
