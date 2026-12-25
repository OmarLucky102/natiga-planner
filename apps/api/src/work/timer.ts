import { randomUUID } from 'node:crypto';
import type { Task, User } from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, type SQL, sql } from 'drizzle-orm';
import { Database, type Tx } from '../core/database.js';
import { tasks, timeEntries } from '../db/schema.js';
import { createNext, takeBackNext } from './repeats.js';
import { ownTask, readTask } from './task.reader.js';

/** Ends the user's running session, or only the one that also matches `where`. */
export async function closeRunning(tx: Tx, userId: string, now: Date, where?: SQL): Promise<void> {
  await tx
    .update(timeEntries)
    // A clock set back since the start must not make the session end before it began.
    .set({ endedAt: sql`max(${timeEntries.startedAt}, ${now.getTime()})` })
    .where(and(eq(timeEntries.userId, userId), isNull(timeEntries.endedAt), where));
}

@Injectable()
export class Timer {
  constructor(@Inject(Database) private readonly database: Database) {}

  start(user: User, id: string): Promise<Task> {
    return this.database.write(async (tx) => {
      const before = await readTask(tx, user.id, id);
      if (before.runningSince !== null) return before;
      const now = new Date();
      await closeRunning(tx, user.id, now);
      await tx.insert(timeEntries).values({ id: randomUUID(), userId: user.id, taskId: id, startedAt: now, createdAt: now });
      if (before.completedAt !== null) await this.reopenIn(tx, user, id);
      return readTask(tx, user.id, id);
    });
  }

  stop(userId: string, id: string): Promise<Task> {
    return this.database.write(async (tx) => {
      await closeRunning(tx, userId, new Date(), eq(timeEntries.taskId, id));
      return readTask(tx, userId, id);
    });
  }

  complete(user: User, id: string): Promise<Task> {
    return this.database.write(async (tx) => {
      const before = await readTask(tx, user.id, id);
      if (before.completedAt !== null) return before;
      const now = new Date();
      await closeRunning(tx, user.id, now, eq(timeEntries.taskId, id));
      await this.setFinished(tx, user.id, id, now);
      await createNext(tx, user, id, now);
      return readTask(tx, user.id, id);
    });
  }

  reopen(user: User, id: string): Promise<Task> {
    return this.database.write(async (tx) => {
      await this.reopenIn(tx, user, id);
      return readTask(tx, user.id, id);
    });
  }

  private async reopenIn(tx: Tx, user: User, id: string): Promise<void> {
    await takeBackNext(tx, user, id);
    await this.setFinished(tx, user.id, id, null);
  }

  private async setFinished(tx: Tx, userId: string, id: string, completedAt: Date | null): Promise<void> {
    await tx.update(tasks).set({ completedAt, updatedAt: new Date() }).where(ownTask(userId, id));
  }
}
