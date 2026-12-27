import { Module } from '@nestjs/common';
import { CalendarController } from './calendar.controller.js';
import { CalendarReader } from './calendar.reader.js';
import { Calendar } from './calendar.service.js';
import { SheetController } from './sheet.controller.js';
import { Sheets } from './sheet.js';

@Module({ controllers: [CalendarController, SheetController], providers: [Calendar, CalendarReader, Sheets] })
export class CalendarModule {}
