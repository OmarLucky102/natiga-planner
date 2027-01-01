import { Module } from '@nestjs/common';
import { Brains } from './brain.js';
import { IdeasController } from './ideas.controller.js';
import { Ideas } from './ideas.js';

@Module({ controllers: [IdeasController], providers: [Ideas, Brains] })
export class IdeasModule {}
