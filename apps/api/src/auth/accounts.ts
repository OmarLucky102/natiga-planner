import type { User } from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { CONFIG, type Config } from '../core/config.js';
import { Database, type Reader } from '../core/database.js';
import { ApiException } from '../core/errors.js';
import type { Auth, InputOf } from '../core/http.js';
import { users } from '../db/schema.js';
import { Attempts } from './attempts.js';
import { createAccount } from './new-account.js';
import { hashPassword, NO_ACCOUNT_HASH, verifyPassword } from './password.js';
import { Sessions, type SignedIn, userColumns } from './sessions.js';
import { sameText } from './tokens.js';

const registrationClosed = () => new ApiException('REGISTRATION_CLOSED', 'The account already exists');
const invalidCredentials = () => new ApiException('INVALID_CREDENTIALS', 'Wrong email or password');
const wrongPassword = () => new ApiException('WRONG_PASSWORD', 'The current password is wrong');

/** `address` is the network client, see `clientAddress`. */
@Injectable()
export class Accounts {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(Attempts) private readonly attempts: Attempts,
    @Inject(Sessions) private readonly sessions: Sessions,
  ) {}

  async status() {
    return { registrationOpen: !(await this.exists(this.database.db)), setupCodeRequired: this.config.setupCode !== undefined };
  }

  async register(input: InputOf<'register'>['body'], address: string): Promise<SignedIn> {
    const { password, setupCode = '', ...profile } = input;
    // Saves the hashing once there is an account. What decides is the same check inside the write.
    if (await this.exists(this.database.db)) throw registrationClosed();
    const key = `setup:${address}`;
    await this.attempts.count(key);
    if (this.config.setupCode !== undefined && !sameText(setupCode, this.config.setupCode)) {
      throw new ApiException('SETUP_CODE_INVALID', 'The setup code is wrong');
    }
    const passwordHash = await hashPassword(password);
    return this.database.write(async (tx) => {
      if (await this.exists(tx)) throw registrationClosed();
      const user = await createAccount(tx, { ...profile, passwordHash });
      await this.attempts.forget(tx, key);
      return this.sessions.open(tx, user);
    });
  }

  async login({ email, password }: InputOf<'login'>['body'], address: string): Promise<SignedIn> {
    const key = `login:${address}`;
    await this.attempts.count(key);
    const account = await this.database.db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.email, email)).get();
    const correct = await verifyPassword(password, account?.passwordHash ?? NO_ACCOUNT_HASH);
    if (!account || !correct) throw invalidCredentials();
    return this.database.write(async (tx) => {
      // Not found if the password was changed while this one was being checked.
      const user = await tx.select(userColumns).from(users).where(and(eq(users.email, email), eq(users.passwordHash, account.passwordHash))).get();
      if (!user) throw invalidCredentials();
      await this.attempts.forget(tx, key);
      return this.sessions.open(tx, user);
    });
  }

  async update(userId: string, patch: InputOf<'updateMe'>['body']): Promise<User> {
    return this.database.write((tx) =>
      tx.update(users).set({ ...patch, updatedAt: new Date() }).where(eq(users.id, userId)).returning(userColumns).get(),
    );
  }

  async changePassword(auth: Auth, { currentPassword, newPassword }: InputOf<'changePassword'>['body']): Promise<void> {
    const userId = auth.user.id;
    const key = `password:${userId}`;
    await this.attempts.count(key);
    const account = await this.database.db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, userId)).get();
    if (!account || !(await verifyPassword(currentPassword, account.passwordHash))) throw wrongPassword();
    const passwordHash = await hashPassword(newPassword);
    await this.database.write(async (tx) => {
      const changed = await tx
        .update(users)
        .set({ passwordHash, updatedAt: new Date() })
        .where(and(eq(users.id, userId), eq(users.passwordHash, account.passwordHash)))
        .returning({ id: users.id });
      // Another device changed it first, so what was checked is no longer the current password.
      if (changed.length === 0) throw wrongPassword();
      await this.sessions.endOthers(tx, auth);
      await this.attempts.forget(tx, key);
    });
  }

  private async exists(reader: Reader): Promise<boolean> {
    return (await reader.select({ id: users.id }).from(users).limit(1)).length > 0;
  }
}
