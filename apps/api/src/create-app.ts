import { type DynamicModule, Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AuthModule } from './auth/auth.module.js';
import { CalendarModule } from './calendar/calendar.module.js';
import { CONFIG, type Config } from './core/config.js';
import { Database } from './core/database.js';
import { ApiExceptionFilter } from './core/errors.js';
import { HealthController } from './core/health.controller.js';
import { ContractInterceptor } from './core/http.js';
import { IdeasModule } from './ideas/ideas.module.js';
import { MoneyModule } from './money/money.module.js';
import { NoticesModule } from './notices/notices.module.js';
import { WorkModule } from './work/work.module.js';

@Global()
@Module({})
class CoreModule {
  static with(config: Config): DynamicModule {
    return { module: CoreModule, providers: [{ provide: CONFIG, useValue: config }, { provide: Database, useFactory: () => Database.open(config) }], exports: [CONFIG, Database] };
  }
}

@Module({})
class AppModule {
  static with(config: Config): DynamicModule {
    return {
      module: AppModule,
      imports: [CoreModule.with(config), AuthModule, WorkModule, CalendarModule, MoneyModule, IdeasModule, NoticesModule],
      controllers: [HealthController],
      providers: [
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
        { provide: APP_INTERCEPTOR, useClass: ContractInterceptor },
      ],
    };
  }
}

export async function createApp(config: Config, options: { quiet?: boolean } = {}): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.with(config), {
    logger: options.quiet ? false : ['log', 'warn', 'error'],
    abortOnError: false,
  });
  app.setGlobalPrefix('api');
  // One proxy in front: Vercel in production, the Vite dev server locally.
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cookieParser());
  app.use((_req: unknown, res: { setHeader(name: string, value: string): void }, next: () => void) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  return app;
}
