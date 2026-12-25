import { randomUUID } from 'node:crypto';
import type { User } from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, ne } from 'drizzle-orm';
import { CONFIG, type Config } from '../core/config.js';
import { Database, type Tx } from '../core/database.js';
import type { Auth } from '../core/http.js';
import { authSessions, users } from '../db/schema.js';
import { type AccessClaims, newRefreshSecret, nextRefreshSecret, sameText, sha256 } from './tokens.js';

const SESSION_MS = 60 * 24 * 60 * 60_000;
/** How long the secret before the last rotation still works: a second tab, or an answer that got lost. */
const GRACE_MS = 60_000;

/** The columns of a user that may leave the server. */
export const userColumns = {
  id: users.id,
  email: users.email,
  displayName: users.displayName,
  locale: users.locale,
  timeZone: users.timeZone,
  weekStart: users.weekStart,
  dayMinutes: users.dayMinutes,
  payDay: users.payDay,
};

export interface SignedIn {
  user: User;
  sessionId: string;
  /** The value of the refresh cookie: `<session id>.<secret>`. */
  refreshToken: string;
  expiresAt: Date;
}

@Injectable()
export class Sessions {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  async open(tx: Tx, user: User): Promise<SignedIn> {
    const sessionId = randomUUID();
    const secret = newRefreshSecret();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_MS);
    await tx.insert(authSessions).values({ id: sessionId, userId: user.id, tokenHash: sha256(secret), rotatedAt: now, expiresAt, createdAt: now });
    return { user, sessionId, refreshToken: `${sessionId}.${secret}`, expiresAt };
  }

  /** Loads who is signed in. Undefined once the session was ended, whatever the access token says. */
  find({ userId, sessionId }: AccessClaims): Promise<Auth | undefined> {
    return this.database.db
      .select({ sessionId: authSessions.id, user: userColumns })
      .from(authSessions)
      .innerJoin(users, eq(users.id, authSessions.userId))
      .where(and(eq(authSessions.id, sessionId), eq(authSessions.userId, userId), gt(authSessions.expiresAt, new Date())))
      .get();
  }

  /** Undefined when the token is not good. If it names a session, that session is over. */
  async refresh(refreshToken: string): Promise<SignedIn | undefined> {
    const { sessionId, secret } = parseRefreshToken(refreshToken);
    const presented = sha256(secret);
    const nextSecret = nextRefreshSecret(secret, this.config.jwtSecret);
    return this.database.write(async (tx) => {
      const row = await tx
        .select({ session: authSessions, user: userColumns })
        .from(authSessions)
        .innerJoin(users, eq(users.id, authSessions.userId))
        .where(eq(authSessions.id, sessionId))
        .get();
      if (!row) return undefined;
      const { session, user } = row;
      const signedIn = { user, sessionId, refreshToken: `${sessionId}.${nextSecret}` };
      const now = new Date();
      if (session.expiresAt > now && sameText(presented, session.tokenHash)) {
        const expiresAt = new Date(now.getTime() + SESSION_MS);
        await tx
          .update(authSessions)
          .set({ tokenHash: sha256(nextSecret), previousTokenHash: presented, rotatedAt: now, expiresAt })
          .where(eq(authSessions.id, sessionId));
        return { ...signedIn, expiresAt };
      }
      const rotatedJustNow = now.getTime() - session.rotatedAt.getTime() <= GRACE_MS;
      if (rotatedJustNow && session.previousTokenHash && sameText(presented, session.previousTokenHash)) {
        return { ...signedIn, expiresAt: session.expiresAt };
      }
      // Expired, or someone holds an old copy of the cookie: which of the two is the owner cannot be known.
      await tx.delete(authSessions).where(eq(authSessions.id, sessionId));
      return undefined;
    });
  }

  async end(sessionId: string): Promise<void> {
    await this.database.write((tx) => tx.delete(authSessions).where(eq(authSessions.id, sessionId)));
  }

  async endOthers(tx: Tx, { sessionId, user }: Auth): Promise<void> {
    await tx.delete(authSessions).where(and(eq(authSessions.userId, user.id), ne(authSessions.id, sessionId)));
  }
}

export function parseRefreshToken(refreshToken: string): { sessionId: string; secret: string } {
  const [sessionId = '', secret = ''] = refreshToken.split('.');
  return { sessionId, secret };
}
