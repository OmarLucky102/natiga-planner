// Applies apps/api/drizzle/*.sql to DATABASE_URL. Safe to run again: applied migrations are skipped.
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
if (existsSync('.env')) process.loadEnvFile('.env');

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set. Run `npm run setup` from the project root first.');
const local = url.startsWith('file:');
if (local) mkdirSync(dirname(resolve(url.slice('file:'.length))), { recursive: true });

const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN || undefined });
if (local) await client.execute('pragma journal_mode = wal');
await migrate(drizzle(client), { migrationsFolder: './drizzle' });
const enforced = Number((await client.execute('pragma foreign_keys')).rows[0]?.[0]);
client.close();
if (enforced !== 1) throw new Error('This database does not enforce foreign keys, so relations would not be protected. Do not use it.');
console.log(`Database is up to date (${local ? url : new URL(url).host}).`);
