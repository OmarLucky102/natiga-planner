import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { Logger } from '@nestjs/common';
import { loadConfig } from './core/config.js';
import { createApp } from './create-app.js';

const envFile = new URL('../.env', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

const config = loadConfig(process.env);
const app = await createApp(config);
app.enableShutdownHooks();
await (config.host ? app.listen(config.port, config.host) : app.listen(config.port));
// Says which data this is, because a hosted DATABASE_URL left in the terminal wins over .env.
Logger.log(`Database: ${config.databaseUrl.startsWith('file:') ? config.databaseUrl : new URL(config.databaseUrl).host}`, 'Database');
