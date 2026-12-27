import { type LocalDate, zYearParams } from '@life/contract';
import { Controller, Inject } from '@nestjs/common';
import { ApiException } from '../core/errors.js';
import { type Auth, CurrentAuth, Input, type InputOf, Route } from '../core/http.js';
import { Calendar } from './calendar.service.js';

@Controller()
export class CalendarController {
  constructor(@Inject(Calendar) private readonly calendar: Calendar) {}

  @Route('today')
  today(@CurrentAuth() auth: Auth) {
    return this.calendar.today(auth.user);
  }

  @Route('day')
  day(@Input() { params }: InputOf<'day'>, @CurrentAuth() auth: Auth) {
    checkYear(params.date);
    return this.calendar.day(auth.user, params.date);
  }

  @Route('week')
  week(@Input() { params }: InputOf<'week'>, @CurrentAuth() auth: Auth) {
    checkYear(params.date);
    return this.calendar.week(auth.user, params.date);
  }

  @Route('year')
  year(@Input() { params, query }: InputOf<'year'>, @CurrentAuth() auth: Auth) {
    return this.calendar.year(auth.user, params.year, query);
  }
}

/** The years the year grid has. The date helpers fail near the years 0 and 9999. */
export function checkYear(date: LocalDate): void {
  if (zYearParams.safeParse({ year: date.slice(0, 4) }).success) return;
  throw new ApiException('VALIDATION', 'Some values are not valid', { date: 'The year must be from 2000 to 2100' });
}
