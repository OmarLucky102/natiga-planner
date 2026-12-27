import { Controller, Inject } from '@nestjs/common';
import { type Auth, CurrentAuth, Input, type InputOf, Route } from '../core/http.js';
import { checkYear } from './calendar.controller.js';
import { Sheets } from './sheet.js';

@Controller()
export class SheetController {
  constructor(@Inject(Sheets) private readonly sheets: Sheets) {}

  @Route('weekSheet')
  read(@Input() { params }: InputOf<'weekSheet'>, @CurrentAuth() auth: Auth) {
    checkYear(params.date);
    return this.sheets.read(auth.user, params.date);
  }

  @Route('saveWeekSheet')
  save(@Input() { params, body }: InputOf<'saveWeekSheet'>, @CurrentAuth() auth: Auth) {
    checkYear(params.date);
    return this.sheets.save(auth.user, params.date, body);
  }

  @Route('saveDayPage')
  saveDay(@Input() { params, body }: InputOf<'saveDayPage'>, @CurrentAuth() auth: Auth) {
    checkYear(params.date);
    return this.sheets.saveDay(auth.user.id, params.date, body);
  }

  @Route('createWeekGoal')
  createGoal(@Input() { params, body }: InputOf<'createWeekGoal'>, @CurrentAuth() auth: Auth) {
    checkYear(params.date);
    return this.sheets.createGoal(auth.user, params.date, body);
  }

  @Route('repeatWeekGoals')
  repeatGoals(@Input() { params }: InputOf<'repeatWeekGoals'>, @CurrentAuth() auth: Auth) {
    checkYear(params.date);
    return this.sheets.repeatGoals(auth.user, params.date);
  }

  @Route('updateWeekGoal')
  updateGoal(@Input() { params, body }: InputOf<'updateWeekGoal'>, @CurrentAuth() auth: Auth) {
    return this.sheets.updateGoal(auth.user.id, params.id, body);
  }

  @Route('deleteWeekGoal')
  deleteGoal(@Input() { params }: InputOf<'deleteWeekGoal'>, @CurrentAuth() auth: Auth) {
    return this.sheets.deleteGoal(auth.user.id, params.id);
  }
}
