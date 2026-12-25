import { AsyncLocalStorage } from 'node:async_hooks';
import type { Client } from '@libsql/client';
import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { drizzle } from 'drizzle-orm/libsql/web';
import * as schema from '../db/schema.js';
import type { Config } from './config.js';

export type Db = LibSQLDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** For readers that must also work inside a write. */
export type Reader = Db | Tx;

const isBusy = (error: unknown) =>
  [error, (error as { cause?: unknown } | null)?.cause].some((e) => (e as { code?: unknown } | null)?.code === 'SQLITE_BUSY');

@Injectable()
export class Database implements OnModuleDestroy {
  /** For reads. Every change goes through `write`. */
  readonly db: Db;
  private tail: Promise<unknown> = Promise.resolve();
  private readonly inWrite = new AsyncLocalStorage<true>();

  constructor(readonly client: Client) {
    this.db = drizzle(client, { schema });
  }

  /** The native SQLite library is loaded only for a local file; a hosted database is reached over HTTP. */
  static async open(config: Config): Promise<Database> {
    const { createClient } = config.databaseUrl.startsWith('file:') ? await import('@libsql/client') : await import('@libsql/client/web');
    return new Database(createClient({ url: config.databaseUrl, authToken: config.databaseAuthToken }));
  }

  /**
   * Runs `work` in a transaction, one at a time within this process. SQLite allows a single writer, and a
   * local file answers a second one with SQLITE_BUSY instead of waiting. Inside `work` use only `tx`.
   */
  async write<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    if (this.inWrite.getStore()) throw new Error('write() called inside write(), which would wait for itself: pass tx down instead');
    const result = this.tail.then(() => this.attempt(work, 3));
    this.tail = result.catch(() => undefined);
    return result;
  }

  private async attempt<T>(work: (tx: Tx) => Promise<T>, attempts: number): Promise<T> {
    try {
      return await this.db.transaction((tx) => this.inWrite.run(true, () => work(tx)));
    } catch (error) {
      // Another server instance is writing. The failed attempt was rolled back, so running it again is safe.
      if (attempts <= 1 || !isBusy(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 100));
      return this.attempt(work, attempts - 1);
    }
  }

  async ping(): Promise<void> {
    await this.db.run(sql`select 1`);
  }

  async onModuleDestroy(): Promise<void> {
    await this.tail;
    this.client.close();
  }
}
