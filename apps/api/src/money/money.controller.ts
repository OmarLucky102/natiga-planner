import { Controller, Inject } from '@nestjs/common';
import { type Auth, CurrentAuth, Input, type InputOf, Route } from '../core/http.js';
import { MoneyService } from './money.service.js';

@Controller()
export class MoneyController {
  constructor(@Inject(MoneyService) private readonly money: MoneyService) {}

  @Route('money')
  month(@Input() { params }: InputOf<'money'>, @CurrentAuth() auth: Auth) {
    return this.money.month(auth.user, params.date);
  }

  @Route('createMoneyEntry')
  create(@Input() { body }: InputOf<'createMoneyEntry'>, @CurrentAuth() auth: Auth) {
    return this.money.create(auth.user.id, body);
  }

  @Route('updateMoneyEntry')
  update(@Input() { params, body }: InputOf<'updateMoneyEntry'>, @CurrentAuth() auth: Auth) {
    return this.money.update(auth.user.id, params.id, body);
  }

  @Route('deleteMoneyEntry')
  delete(@Input() { params }: InputOf<'deleteMoneyEntry'>, @CurrentAuth() auth: Auth) {
    return this.money.delete(auth.user.id, params.id);
  }

  @Route('createMoneyCategory')
  createCategory(@Input() { body }: InputOf<'createMoneyCategory'>, @CurrentAuth() auth: Auth) {
    return this.money.createCategory(auth.user.id, body);
  }

  @Route('updateMoneyCategory')
  updateCategory(@Input() { params, body }: InputOf<'updateMoneyCategory'>, @CurrentAuth() auth: Auth) {
    return this.money.updateCategory(auth.user.id, params.id, body);
  }

  @Route('deleteMoneyCategory')
  deleteCategory(@Input() { params }: InputOf<'deleteMoneyCategory'>, @CurrentAuth() auth: Auth) {
    return this.money.deleteCategory(auth.user.id, params.id);
  }
}
