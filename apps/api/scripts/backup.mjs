// Writes a complete copy of the local database to apps/api/data/backups. Safe while the app is running.
// Copying life.db by hand is not: the newest changes are in life.db-wal beside it.
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';

process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
if (existsSync('.env')) process.loadEnvFile('.env');

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set. Run `npm run setup` from the project root first.');
if (!url.startsWith('file:')) throw new Error('This copies a local database only. Turso keeps its own backups.');
const source = resolve(url.slice('file:'.length));
if (!existsSync(source)) throw new Error(`There is no database at ${source}.`);

const folder = join(dirname(source), 'backups');
mkdirSync(folder, { recursive: true });
const target = join(folder, `life-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.db`);

const client = createClient({ url });
await client.execute({ sql: 'vacuum into ?', args: [target] });
client.close();

const copy = createClient({ url: `file:${target}` });
const check = String((await copy.execute('pragma integrity_check')).rows[0]?.[0]);
const tasks = Number((await copy.execute('select count(*) from tasks')).rows[0]?.[0]);
copy.close();
if (check !== 'ok') throw new Error(`The copy is damaged: ${check}`);
console.log(`Saved ${tasks} tasks to ${target}`);
