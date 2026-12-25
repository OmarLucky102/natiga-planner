import { randomUUID } from 'node:crypto';
import { type Locale, MAX_COURSE_TASKS, type User } from '@life/contract';
import { and, eq } from 'drizzle-orm';
import type { Tx } from '../core/database.js';
import { tasks } from '../db/schema.js';
import { invalid } from './invalid.js';

const WORD: Record<Locale, string> = { ar: 'الدرس', en: 'Lesson' };
/** Up to 9 digits, so a stray title cannot push the numbers past what is exact. */
const NUMBERED = new RegExp(`^(?:${WORD.ar}|${WORD.en}) ([1-9]\\d{0,8})$`);

/** Adds numbered lessons at the end of a course, continuing from the highest number in either language. */
export async function appendLessons(tx: Tx, user: User, courseId: string, count: number): Promise<void> {
  const existing = await tx
    .select({ title: tasks.title, position: tasks.position })
    .from(tasks)
    .where(and(eq(tasks.userId, user.id), eq(tasks.projectId, courseId)));
  if (existing.length + count > MAX_COURSE_TASKS) throw invalid('count', `A course holds at most ${MAX_COURSE_TASKS} tasks`);
  const lastNumber = Math.max(0, ...existing.map(({ title }) => Number(NUMBERED.exec(title)?.[1] ?? 0)));
  const lastPosition = Math.max(0, ...existing.map(({ position }) => position));
  const now = new Date();
  await tx.insert(tasks).values(
    Array.from({ length: count }, (_, i) => ({
      id: randomUUID(),
      userId: user.id,
      projectId: courseId,
      title: `${WORD[user.locale]} ${lastNumber + i + 1}`,
      position: lastPosition + i + 1,
      createdAt: now,
      updatedAt: now,
    })),
  );
}
