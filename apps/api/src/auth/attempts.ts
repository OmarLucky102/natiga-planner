import { isIPv6 } from 'node:net';
import { Inject, Injectable } from '@nestjs/common';
import { eq, lt, sql } from 'drizzle-orm';
import { Database, type Tx } from '../core/database.js';
import { ApiException } from '../core/errors.js';
import { authAttempts } from '../db/schema.js';

const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60_000;
const KEEP_MS = 24 * 60 * 60_000;

/** One network client. An IPv6 customer owns a whole /64, so its last half says nothing. */
export function clientAddress(ip: string | undefined): string {
  const address = (ip ?? '').replace(/^::ffff:(?=\d+\.)/i, '').replace(/%.*$/, '');
  if (!isIPv6(address)) return address;
  const [head = '', tail] = address.split('::');
  const groups = head.split(':').filter(Boolean);
  if (tail !== undefined) {
    const last = tail.split(':').filter(Boolean);
    groups.push(...Array<string>(Math.max(0, 8 - groups.length - last.length)).fill('0'), ...last);
  }
  return `${groups.slice(0, 4).map((group) => Number.parseInt(group, 16).toString(16)).join(':')}::/64`;
}

@Injectable()
export class Attempts {
  constructor(@Inject(Database) private readonly database: Database) {}

  /** Counts one attempt before it is judged, so attempts sent at the same moment cannot slip past the limit. */
  async count(key: string): Promise<void> {
    const now = Date.now();
    const windowStart = new Date(now - (now % WINDOW_MS));
    const row = await this.database.write(async (tx) => {
      await tx.delete(authAttempts).where(lt(authAttempts.windowStart, new Date(now - KEEP_MS)));
      return tx
        .insert(authAttempts)
        .values({ key, windowStart, count: 1 })
        .onConflictDoUpdate({ target: [authAttempts.key, authAttempts.windowStart], set: { count: sql`${authAttempts.count} + 1` } })
        .returning({ count: authAttempts.count })
        .get();
    });
    if (row.count > MAX_ATTEMPTS) throw new ApiException('RATE_LIMITED', 'Too many attempts, try again in a few minutes');
  }

  async forget(tx: Tx, key: string): Promise<void> {
    await tx.delete(authAttempts).where(eq(authAttempts.key, key));
  }
}
