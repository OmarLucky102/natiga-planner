import { randomUUID } from 'node:crypto';
import type { AreaColor, Locale, User } from '@life/contract';
import type { Tx } from '../core/database.js';
import { areas, moneyCategories, projects, users } from '../db/schema.js';
import { userColumns } from './sessions.js';

/** In display order. The first one holds the inbox. */
const AREAS: readonly ({ color: AreaColor } & Record<Locale, string>)[] = [
  { color: 'slate', ar: 'شخصي', en: 'Personal' },
  { color: 'blue', ar: 'شغل', en: 'Work' },
  { color: 'violet', ar: 'تعلّم', en: 'Learning' },
  { color: 'teal', ar: 'صحة', en: 'Health' },
];
const INBOX: Record<Locale, string> = { ar: 'متفرقات', en: 'Miscellaneous' };

const SPENDING: Record<Locale, string[]> = {
  ar: ['أكل وشرب', 'مواصلات', 'البيت والفواتير', 'صحة', 'خروجات', 'مشتريات'],
  en: ['Food', 'Transport', 'Home and bills', 'Health', 'Going out', 'Shopping'],
};

export interface NewAccount {
  email: string;
  passwordHash: string;
  displayName: string;
  locale: Locale;
  timeZone: string;
}

/** The user with the areas, the inbox and the spending categories that every account starts with, in the account's language. */
export async function createAccount(tx: Tx, account: NewAccount): Promise<User> {
  const { locale } = account;
  const now = new Date();
  const stamps = { createdAt: now, updatedAt: now };
  const user = await tx.insert(users).values({ id: randomUUID(), ...account, ...stamps }).returning(userColumns).get();
  const firstAreaId = randomUUID();
  await tx.insert(areas).values(
    AREAS.map((area, sortOrder) => ({
      id: sortOrder === 0 ? firstAreaId : randomUUID(), userId: user.id, name: area[locale], color: area.color, sortOrder, ...stamps,
    })),
  );
  await tx.insert(projects).values({ id: randomUUID(), userId: user.id, areaId: firstAreaId, kind: 'project', name: INBOX[locale], isInbox: true, ...stamps });
  await tx.insert(moneyCategories).values(SPENDING[locale].map((name, sortOrder) => ({ id: randomUUID(), userId: user.id, name, sortOrder, ...stamps })));
  return user;
}
