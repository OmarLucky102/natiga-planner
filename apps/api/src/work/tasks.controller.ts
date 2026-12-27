import { Controller, Inject } from '@nestjs/common';
import { type Auth, CurrentAuth, Input, type InputOf, Route } from '../core/http.js';
import { Tasks } from './tasks.js';
import { Timer } from './timer.js';

@Controller()
export class TasksController {
  constructor(
    @Inject(Tasks) private readonly tasks: Tasks,
    @Inject(Timer) private readonly timer: Timer,
  ) {}

  @Route('listTasks')
  list(@Input() { query }: InputOf<'listTasks'>, @CurrentAuth() auth: Auth) {
    return this.tasks.list(auth.user.id, query);
  }

  @Route('createTask')
  create(@Input() { body }: InputOf<'createTask'>, @CurrentAuth() auth: Auth) {
    return this.tasks.create(auth.user, body);
  }

  @Route('moveTasks')
  move(@Input() { body }: InputOf<'moveTasks'>, @CurrentAuth() auth: Auth) {
    return this.tasks.move(auth.user, body);
  }

  @Route('orderTasks')
  order(@Input() { body }: InputOf<'orderTasks'>, @CurrentAuth() auth: Auth) {
    return this.tasks.order(auth.user, body.taskIds);
  }

  @Route('copyTask')
  copy(@Input() { params, body }: InputOf<'copyTask'>, @CurrentAuth() auth: Auth) {
    return this.tasks.copy(auth.user, params.id, body.toDate);
  }

  @Route('skipTask')
  skip(@Input() { params }: InputOf<'skipTask'>, @CurrentAuth() auth: Auth) {
    return this.tasks.skip(auth.user, params.id);
  }

  @Route('getTask')
  get(@Input() { params }: InputOf<'getTask'>, @CurrentAuth() auth: Auth) {
    return this.tasks.get(auth.user.id, params.id);
  }

  @Route('updateTask')
  update(@Input() { params, body }: InputOf<'updateTask'>, @CurrentAuth() auth: Auth) {
    return this.tasks.update(auth.user, params.id, body);
  }

  @Route('deleteTask')
  delete(@Input() { params }: InputOf<'deleteTask'>, @CurrentAuth() auth: Auth) {
    return this.tasks.delete(auth.user.id, params.id);
  }

  @Route('startTask')
  start(@Input() { params }: InputOf<'startTask'>, @CurrentAuth() auth: Auth) {
    return this.timer.start(auth.user, params.id);
  }

  @Route('stopTask')
  stop(@Input() { params }: InputOf<'stopTask'>, @CurrentAuth() auth: Auth) {
    return this.timer.stop(auth.user.id, params.id);
  }

  @Route('completeTask')
  complete(@Input() { params }: InputOf<'completeTask'>, @CurrentAuth() auth: Auth) {
    return this.timer.complete(auth.user, params.id);
  }

  @Route('reopenTask')
  reopen(@Input() { params }: InputOf<'reopenTask'>, @CurrentAuth() auth: Auth) {
    return this.timer.reopen(auth.user, params.id);
  }
}
