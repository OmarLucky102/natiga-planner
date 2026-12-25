import { randomUUID } from 'node:crypto';
import type { Area } from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, type SQL, sql } from 'drizzle-orm';
import { Database, type Reader } from '../core/database.js';
import { ApiException, notFound, violates } from '../core/errors.js';
import type { InputOf } from '../core/http.js';
import { areas, projects } from '../db/schema.js';

/** Display order. The first area is where projects go when none is chosen. */
export const areaOrder = [asc(areas.sortOrder), asc(areas.name)];

const ownArea = (userId: string, id: string) => and(eq(areas.userId, userId), eq(areas.id, id));

function nameTaken(error: unknown): never {
  throw violates(error, 'UNIQUE') ? new ApiException('AREA_NAME_TAKEN', 'Another area has this name') : error;
}

function notEmpty(error: unknown): never {
  throw violates(error, 'FOREIGN KEY') ? new ApiException('AREA_NOT_EMPTY', 'The area still has projects') : error;
}

@Injectable()
export class Areas {
  constructor(@Inject(Database) private readonly database: Database) {}

  list(userId: string): Promise<Area[]> {
    return readAreas(this.database.db, eq(areas.userId, userId));
  }

  create(userId: string, body: InputOf<'createArea'>['body']): Promise<Area> {
    return this.database.write(async (tx) => {
      const id = randomUUID();
      const now = new Date();
      const last = sql`(select coalesce(max(${areas.sortOrder}) + 1, 0) from ${areas} where ${areas.userId} = ${userId})`;
      await tx.insert(areas).values({ id, userId, ...body, sortOrder: last, createdAt: now, updatedAt: now }).catch(nameTaken);
      return readArea(tx, userId, id);
    });
  }

  update(userId: string, id: string, patch: InputOf<'updateArea'>['body']): Promise<Area> {
    return this.database.write(async (tx) => {
      await tx.update(areas).set({ ...patch, updatedAt: new Date() }).where(ownArea(userId, id)).catch(nameTaken);
      return readArea(tx, userId, id);
    });
  }

  async delete(userId: string, id: string): Promise<void> {
    const deleted = await this.database.write((tx) =>
      tx.delete(areas).where(ownArea(userId, id)).returning({ id: areas.id }).catch(notEmpty),
    );
    if (deleted.length === 0) throw notFound('Area');
  }
}

function readAreas(reader: Reader, where: SQL | undefined): Promise<Area[]> {
  return reader
    .select({ id: areas.id, name: areas.name, color: areas.color, sortOrder: areas.sortOrder, projectCount: count(projects.id) })
    .from(areas)
    .leftJoin(projects, and(eq(projects.userId, areas.userId), eq(projects.areaId, areas.id)))
    .where(where)
    .groupBy(areas.id)
    .orderBy(...areaOrder);
}

async function readArea(reader: Reader, userId: string, id: string): Promise<Area> {
  const [area] = await readAreas(reader, ownArea(userId, id));
  if (!area) throw notFound('Area');
  return area;
}
