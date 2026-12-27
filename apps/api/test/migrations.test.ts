import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { expect, it } from 'vitest';

const folder = fileURLToPath(new URL('../drizzle', import.meta.url));

it('keeps everything that was recorded with the first version', async () => {
  const dir = mkdtempSync(join(process.env.LIFE_TEST_DATA!, 'migrate-'));
  cpSync(folder, join(dir, 'first'), { recursive: true });
  const journal = join(dir, 'first/meta/_journal.json');
  const { entries, ...rest } = JSON.parse(readFileSync(journal, 'utf8'));
  writeFileSync(journal, JSON.stringify({ ...rest, entries: entries.slice(0, 1) }));
  const client = createClient({ url: `file:${join(dir, 'old.db').replaceAll('\\', '/')}` });
  try {
    await migrate(drizzle(client), { migrationsFolder: join(dir, 'first') });
    await client.executeMultiple(`
      insert into users (id, email, display_name, password_hash, locale, time_zone, created_at, updated_at) values ('u', 'e', 'n', 'h', 'ar', 'UTC', 1, 1);
      insert into areas values ('a', 'u', 'A', 'blue', 0, 1, 1);
      insert into projects (id, user_id, area_id, kind, name, created_at, updated_at) values ('p', 'u', 'a', 'project', 'P', 1, 1);
      insert into tasks (id, user_id, project_id, title, position, created_at, updated_at) values ('t', 'u', 'p', 'T', 1, 1, 1);
      insert into time_entries values ('s', 'u', 't', 1, 2, 1);
      insert into task_postponements values ('q', 'u', 't', '2027-01-01', '2027-01-02', 1);`);
    await migrate(drizzle(client), { migrationsFolder: folder });

    const count = async (table: string) => Number((await client.execute(`select count(*) from ${table}`)).rows[0]![0]);
    for (const table of ['users', 'areas', 'projects', 'tasks', 'time_entries', 'task_postponements']) expect(await count(table), table).toBe(1);
    expect((await client.execute('select priority, day_order, planned_time from tasks')).rows[0]).toMatchObject({ priority: 'normal', day_order: null, planned_time: null });
    expect((await client.execute('select day_minutes from users')).rows[0]).toMatchObject({ day_minutes: 300 });
    expect((await client.execute('pragma foreign_key_check')).rows).toEqual([]);
    await expect(client.execute(`update tasks set priority = 'urgent'`)).rejects.toThrow(/CHECK/);
    await expect(client.execute(`update tasks set planned_time = '9:30'`)).rejects.toThrow(/CHECK/);
  } finally {
    client.close();
  }
});
