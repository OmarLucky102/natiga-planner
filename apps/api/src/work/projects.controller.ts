import { Controller, Inject } from '@nestjs/common';
import { type Auth, CurrentAuth, Input, type InputOf, Route } from '../core/http.js';
import { Projects } from './projects.js';

@Controller()
export class ProjectsController {
  constructor(@Inject(Projects) private readonly projects: Projects) {}

  @Route('listProjects')
  list(@Input() { query }: InputOf<'listProjects'>, @CurrentAuth() auth: Auth) {
    return this.projects.list(auth.user, query);
  }

  @Route('createProject')
  create(@Input() { body }: InputOf<'createProject'>, @CurrentAuth() auth: Auth) {
    return this.projects.create(auth.user, body);
  }

  @Route('getProject')
  get(@Input() { params }: InputOf<'getProject'>, @CurrentAuth() auth: Auth) {
    return this.projects.get(auth.user, params.id);
  }

  @Route('updateProject')
  update(@Input() { params, body }: InputOf<'updateProject'>, @CurrentAuth() auth: Auth) {
    return this.projects.update(auth.user, params.id, body);
  }

  @Route('deleteProject')
  delete(@Input() { params }: InputOf<'deleteProject'>, @CurrentAuth() auth: Auth) {
    return this.projects.delete(auth.user, params.id);
  }

  @Route('addLessons')
  addLessons(@Input() { params, body }: InputOf<'addLessons'>, @CurrentAuth() auth: Auth) {
    return this.projects.addLessons(auth.user, params.id, body.count);
  }
}
