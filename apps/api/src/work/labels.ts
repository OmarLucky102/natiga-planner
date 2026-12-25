import { randomUUID } from 'node:crypto';
import type { Label } from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, exists, type SQL, sql } from 'drizzle-orm';
import { Database, type Reader, type Tx } from '../core/database.js';
import { ApiException, notFound, violates } from '../core/errors.js';
import type { InputOf } from '../core/http.js';
import { labels, projectLabels, projects, taskLabels, tasks } from '../db/schema.js';

type LabelBody = InputOf<'createLabel'>['body'];

const columns = { id: labels.id, name: labels.name, color: labels.color, icon: labels.icon };
const ownLabel = (userId: string, id: string) => and(eq(labels.userId, userId), eq(labels.id, id));
const byName = (a: Label, b: Label) => a.name.localeCompare(b.name, 'ar');

function nameTaken(error: unknown): never {
  throw violates(error, 'UNIQUE') ? new ApiException('LABEL_NAME_TAKEN', 'Another label has this name') : error;
}
function labelMissing(error: unknown): never {
  throw violates(error, 'FOREIGN KEY') ? notFound('Label') : error;
}

const asJson = sql`json_group_array(json_object('id', ${labels.id}, 'name', ${labels.name}, 'color', ${labels.color}, 'icon', ${labels.icon}))`;

/** Columns for readers of tasks and of projects: their labels as JSON, for `toLabels`. */
export const labelsOfTask: SQL<string> = sql`(select ${asJson} from ${taskLabels} cross join ${labels}
  on ${labels.userId} = ${taskLabels.userId} and ${labels.id} = ${taskLabels.labelId}
  where ${taskLabels.userId} = ${tasks.userId} and ${taskLabels.taskId} = ${tasks.id})`;
export const labelsOfProject: SQL<string> = sql`(select ${asJson} from ${projectLabels} cross join ${labels}
  on ${labels.userId} = ${projectLabels.userId} and ${labels.id} = ${projectLabels.labelId}
  where ${projectLabels.userId} = ${projects.userId} and ${projectLabels.projectId} = ${projects.id})`;
export const toLabels = (json: string) => (JSON.parse(json) as Label[]).sort(byName);

export const hasLabel = (reader: Reader, labelId: string) =>
  exists(
    reader
      .select({ id: taskLabels.labelId })
      .from(taskLabels)
      .where(and(eq(taskLabels.userId, tasks.userId), eq(taskLabels.taskId, tasks.id), eq(taskLabels.labelId, labelId))),
  );

export async function setTaskLabels(tx: Tx, userId: string, taskId: string, labelIds: string[]): Promise<void> {
  await tx.delete(taskLabels).where(and(eq(taskLabels.userId, userId), eq(taskLabels.taskId, taskId)));
  const rows = [...new Set(labelIds)].map((labelId) => ({ userId, taskId, labelId }));
  if (rows.length > 0) await tx.insert(taskLabels).values(rows).catch(labelMissing);
}

export async function setProjectLabels(tx: Tx, userId: string, projectId: string, labelIds: string[]): Promise<void> {
  await tx.delete(projectLabels).where(and(eq(projectLabels.userId, userId), eq(projectLabels.projectId, projectId)));
  const rows = [...new Set(labelIds)].map((labelId) => ({ userId, projectId, labelId }));
  if (rows.length > 0) await tx.insert(projectLabels).values(rows).catch(labelMissing);
}

@Injectable()
export class Labels {
  constructor(@Inject(Database) private readonly database: Database) {}

  async list(userId: string): Promise<Label[]> {
    return (await this.database.db.select(columns).from(labels).where(eq(labels.userId, userId))).sort(byName);
  }

  create(userId: string, body: LabelBody): Promise<Label> {
    const now = new Date();
    return this.database.write((tx) =>
      tx.insert(labels).values({ id: randomUUID(), userId, ...body, createdAt: now, updatedAt: now }).returning(columns).get().catch(nameTaken),
    );
  }

  async update(userId: string, id: string, body: LabelBody): Promise<Label> {
    const label = await this.database.write((tx) =>
      tx.update(labels).set({ ...body, updatedAt: new Date() }).where(ownLabel(userId, id)).returning(columns).get().catch(nameTaken),
    );
    if (!label) throw notFound('Label');
    return label;
  }

  async delete(userId: string, id: string): Promise<void> {
    const deleted = await this.database.write((tx) => tx.delete(labels).where(ownLabel(userId, id)).returning({ id: labels.id }));
    if (deleted.length === 0) throw notFound('Label');
  }
}
