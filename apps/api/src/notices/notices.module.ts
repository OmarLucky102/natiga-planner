import { Module } from '@nestjs/common';
import { NoticesController } from './notices.controller.js';
import { Notices } from './notices.js';
import { Push } from './push.js';

@Module({ controllers: [NoticesController], providers: [Notices, Push] })
export class NoticesModule {}
