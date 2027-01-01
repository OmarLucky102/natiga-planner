import { z } from 'zod';

const zEnv = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
    PORT: z.coerce.number().int().default(3001),
    API_PORT: z.coerce.number().int().optional(),
    HOST: z.string().optional(),
    DATABASE_URL: z.string().min(1),
    DATABASE_AUTH_TOKEN: z.string().optional(),
    JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
    SETUP_CODE: z.string().optional(),
    ALLOWED_ORIGINS: z.string().default(''),
    /** Vercel sends it with every scheduled request. Without one, nothing can start the notices. */
    CRON_SECRET: z.string().min(16, 'must be at least 16 characters').or(z.literal('')).optional(),
    VERCEL_ENV: z.string().optional(),
    VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
  })
  // Anything deployed is production whatever NODE_ENV says, so a copied .env cannot switch protection off.
  .transform((e) => ({ ...e, production: e.NODE_ENV === 'production' || ['production', 'preview'].includes(e.VERCEL_ENV ?? '') }))
  .refine((e) => !e.production || (e.SETUP_CODE ?? '').length >= 12, {
    path: ['SETUP_CODE'],
    message: 'must be at least 12 characters in production, or anyone could create the account first',
  });

export interface Config {
  production: boolean;
  port: number;
  /** Undefined listens on every address. */
  host: string | undefined;
  databaseUrl: string;
  databaseAuthToken: string | undefined;
  jwtSecret: string;
  setupCode: string | undefined;
  allowedOrigins: string[];
  cronSecret: string | undefined;
  /** Where the app is, told to the services that deliver notices. */
  siteUrl: string;
}

export const CONFIG = Symbol('CONFIG');

export function loadConfig(env: Record<string, string | undefined>): Config {
  const parsed = zEnv.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment. Fix apps/api/.env (see .env.example):\n${lines.join('\n')}`);
  }
  const e = parsed.data;
  return {
    production: e.production,
    port: e.API_PORT ?? e.PORT,
    // Off Vercel only this machine can connect: a direct visitor could fake the address that limits password guesses.
    host: e.HOST || (e.VERCEL_ENV ? undefined : 'localhost'),
    databaseUrl: e.DATABASE_URL,
    databaseAuthToken: e.DATABASE_AUTH_TOKEN || undefined,
    jwtSecret: e.JWT_SECRET,
    setupCode: e.SETUP_CODE || undefined,
    cronSecret: e.CRON_SECRET || undefined,
    siteUrl: `https://${e.VERCEL_PROJECT_PRODUCTION_URL || 'example.com'}`,
    allowedOrigins: e.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
  };
}
