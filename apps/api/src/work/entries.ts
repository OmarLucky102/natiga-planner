import { randomUUID } from 'node:crypto';
import type { TimeEntry } from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, isNull, lt, ne, or } from 'drizzle-orm';
import { Database, type Tx } from '../core/database.js';
import { ApiException, notFound } from '../core/errors.js';
import type { InputOf } from '../core/http.js';
import { tasks, timeEntries } from '../db/schema.js';
import { invalid } from './invalid.js';
import { ownTask } from './task.reader.js';

type Row = typeof timeEntries.$inferSelect;

export const toTimeEntry = ({ id, taskId, startedAt, endedAt }: Row): TimeEntry => ({
  id, taskId, startedAt: startedAt.toISOString(), endedAt: endedAt?.toISOString() ?? null,
});

const ownEntry = (userId: string, id: string) => and(eq(timeEntries.userId, userId), eq(timeEntries.id, id));

@Injectable()
export class Entries {
  constructor(@Inject(Database) private readonly database: Database) {}

  create(userId: string, taskId: string, body: InputOf<'createEntry'>['body']): Promise<TimeEntry> {
    const entry = { id: randomUUID(), userId, taskId, startedAt: new Date(body.startedAt), endedAt: new Date(body.endedAt) };
    return this.database.write(async (tx) => {
      const task = await tx.select({ id: tasks.id }).from(tasks).where(ownTask(userId, taskId)).get();
      if (!task) throw notFound('Task');
      await checkTimes(tx, entry);
      return toTimeEntry(await tx.insert(timeEntries).values({ ...entry, createdAt: new Date() }).returning().get());
    });
  }

  update(userId: string, id: string, patch: InputOf<'updateEntry'>['body']): Promise<TimeEntry> {
    return this.database.write(async (tx) => {
      const before = await tx.select().from(timeEntries).where(ownEntry(userId, id)).get();
      if (!before) throw notFound('Session');
      const after = {
        ...before,
        ...(patch.startedAt === undefined ? {} : { startedAt: new Date(patch.startedAt) }),
        ...(patch.endedAt === undefined ? {} : { endedAt: new Date(patch.endedAt) }),
      };
      await checkTimes(tx, after);
      await tx.update(timeEntries).set({ startedAt: after.startedAt, endedAt: after.endedAt }).where(ownEntry(userId, id));
      return toTimeEntry(after);
    });
  }

  async delete(userId: string, id: string): Promise<void> {
    const deleted = await this.database.write((tx) => tx.delete(timeEntries).where(ownEntry(userId, id)).returning({ id: timeEntries.id }));
    if (deleted.length === 0) throw notFound('Session');
  }
}

/** Refuses a session that is reversed, in the future, or on top of another one. A running session has no end, so it takes everything after its start. */
async function checkTimes(tx: Tx, { id, userId, startedAt, endedAt }: Pick<Row, 'id' | 'userId' | 'startedAt' | 'endedAt'>): Promise<void> {
  if (endedAt && endedAt <= startedAt) throw invalid('endedAt', 'End is not after the start');
  if ((endedAt ?? startedAt) > new Date()) throw new ApiException('ENTRY_IN_FUTURE', 'A session cannot be in the future');
  const other = await tx
    .select({ id: timeEntries.id })
    .from(timeEntries)
    .where(
      and(
        eq(timeEntries.userId, userId),
        ne(timeEntries.id, id),
        endedAt ? lt(timeEntries.startedAt, endedAt) : undefined,
        or(isNull(timeEntries.endedAt), gt(timeEntries.endedAt, startedAt)),
      ),
    )
    .limit(1);
  if (other.length > 0) throw new ApiException('ENTRY_OVERLAP', 'Another session covers part of this time');
}
