import { Module } from '@nestjs/common';
import { CalendarController } from './calendar.controller.js';
import { CalendarReader } from './calendar.reader.js';
import { Calendar } from './calendar.service.js';

@Module({ controllers: [CalendarController], providers: [Calendar, CalendarReader] })
export class CalendarModule {}
