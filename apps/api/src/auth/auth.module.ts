import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { CONFIG, type Config } from '../core/config.js';
import { Accounts } from './accounts.js';
import { Attempts } from './attempts.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthCookies } from './cookies.js';
import { MeController } from './me.controller.js';
import { OriginGuard } from './origin.guard.js';
import { Sessions } from './sessions.js';
import { ACCESS_TOKEN_MS, AccessTokens } from './tokens.js';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [CONFIG],
      useFactory: (config: Config) => ({
        secret: config.jwtSecret,
        signOptions: { algorithm: 'HS256', expiresIn: ACCESS_TOKEN_MS / 1000 },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [AuthController, MeController],
  providers: [
    Accounts,
    AccessTokens,
    Attempts,
    AuthCookies,
    Sessions,
    // They run in this order.
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AuthModule {}
