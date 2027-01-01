import { addDays, localDate, type LocalDate, type NoticeChoices, type NoticeSettings, type User } from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, gt, inArray, isNotNull, isNull, lt, type SQL } from 'drizzle-orm';
import { userColumns } from '../auth/sessions.js';
import { Database } from '../core/database.js';
import { ApiException, notFound } from '../core/errors.js';
import type { Auth, InputOf } from '../core/http.js';
import { authSessions, noticeDevices, noticeSettings, projects, sentNotices, tasks, timeEntries, users } from '../db/schema.js';
import { moneySigns } from '../money/money-signs.js';
import { type Due, dueInMorning, dueNow, isMorning } from './due.js';
import { type Device, Push } from './push.js';
import { noticeOf, testNotice } from './words.js';

const DEFAULTS: NoticeChoices = { appointments: true, morning: true, timer: true, reminders: true, morningTime: '08:00' };
/** Longer than anything can be due again. */
const FORGET_AFTER_MS = 90 * 24 * 60 * 60_000;

@Injectable()
export class Notices {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(Push) private readonly push: Push,
  ) {}

  async settings(userId: string): Promise<NoticeSettings> {
    const row = await this.database.db.select().from(noticeSettings).where(eq(noticeSettings.userId, userId)).get();
    return { ...DEFAULTS, ...row, checkedAt: row?.checkedAt?.toISOString() ?? null, publicKey: this.push.publicKey };
  }

  async save(userId: string, body: InputOf<'saveNoticeSettings'>['body']): Promise<NoticeSettings> {
    await this.database.write(async (tx) => {
      const insert = tx.insert(noticeSettings).values({ userId, ...body });
      await (Object.keys(body).length > 0 ? insert.onConflictDoUpdate({ target: noticeSettings.userId, set: body }) : insert.onConflictDoNothing());
    });
    return this.settings(userId);
  }

  async saveDevice({ user, sessionId }: Auth, { endpoint, keys }: InputOf<'saveDevice'>['body']): Promise<void> {
    const device = { userId: user.id, sessionId, p256dh: keys.p256dh, auth: keys.auth };
    await this.database.write((tx) =>
      tx.insert(noticeDevices).values({ endpoint, ...device, createdAt: new Date() }).onConflictDoUpdate({ target: noticeDevices.endpoint, set: device }),
    );
  }

  async removeDevice(userId: string, endpoint: string): Promise<void> {
    await this.database.write((tx) => tx.delete(noticeDevices).where(and(eq(noticeDevices.userId, userId), eq(noticeDevices.endpoint, endpoint))));
  }

  async test(user: User, endpoint: string): Promise<void> {
    const [device] = await this.devices(user.id, eq(noticeDevices.endpoint, endpoint));
    if (!device) throw notFound('Device');
    const delivery = await this.push.send(device, testNotice(user.locale));
    if (delivery === 'gone') await this.removeDevice(user.id, endpoint);
    if (delivery !== 'sent') throw new ApiException('NOTICE_NOT_SENT', 'The browser’s service did not take the notice');
  }

  /** Sends everything that is due and was not told before. Safe to call at any time, and twice at once. */
  async run(): Promise<{ sent: number }> {
    const everyone = await this.database.db.select(userColumns).from(users);
    let sent = 0;
    for (const user of everyone) sent += await this.runFor(user);
    return { sent };
  }

  private async runFor(user: User): Promise<number> {
    const now = Date.now();
    await this.database.write(async (tx) => {
      const checkedAt = new Date(now);
      await tx.insert(noticeSettings).values({ userId: user.id, checkedAt }).onConflictDoUpdate({ target: noticeSettings.userId, set: { checkedAt } });
      await tx.delete(sentNotices).where(and(eq(sentNotices.userId, user.id), lt(sentNotices.sentAt, new Date(now - FORGET_AFTER_MS))));
    });
    // Without a device nothing counts as told: one that is turned on a minute later still hears of it.
    let devices = await this.devices(user.id);
    if (devices.length === 0) return 0;

    let sent = 0;
    for (const due of await this.due(user, now)) {
      if (!(await this.claim(user.id, due.key, now))) continue;
      const notice = noticeOf(due, user.locale);
      const deliveries = await Promise.all(devices.map(async (device) => ({ device, result: await this.push.send(device, notice) })));
      const gone = deliveries.filter(({ result }) => result === 'gone').map(({ device }) => device.endpoint);
      if (gone.length > 0) {
        await this.database.write((tx) => tx.delete(noticeDevices).where(inArray(noticeDevices.endpoint, gone)));
        devices = devices.filter(({ endpoint }) => !gone.includes(endpoint));
      }
      if (deliveries.some(({ result }) => result === 'sent')) sent++;
      // Nobody heard it, so the next visit tries again.
      else await this.database.write((tx) => tx.delete(sentNotices).where(and(eq(sentNotices.userId, user.id), eq(sentNotices.key, due.key))));
    }
    return sent;
  }

  /** Marks it as told before telling it, so that two visits at once do not both tell it. False when it was told before. */
  private async claim(userId: string, key: string, now: number): Promise<boolean> {
    const rows = await this.database.write((tx) =>
      tx.insert(sentNotices).values({ userId, key, sentAt: new Date(now) }).onConflictDoNothing().returning({ key: sentNotices.key }),
    );
    return rows.length > 0;
  }

  private devices(userId: string, which?: SQL): Promise<Device[]> {
    return this.database.db
      .select({ endpoint: noticeDevices.endpoint, p256dh: noticeDevices.p256dh, auth: noticeDevices.auth })
      .from(noticeDevices)
      .innerJoin(authSessions, and(eq(authSessions.userId, noticeDevices.userId), eq(authSessions.id, noticeDevices.sessionId)))
      .where(and(eq(noticeDevices.userId, userId), gt(authSessions.expiresAt, new Date()), which));
  }

  private async due(user: User, now: number): Promise<Due[]> {
    const { db } = this.database;
    const { id: userId, timeZone } = user;
    const today = localDate(now, timeZone);
    const choices = await this.settings(userId);
    const timed = and(eq(tasks.userId, userId), isNull(tasks.completedAt), isNotNull(tasks.plannedTime));
    const [rows, running] = await Promise.all([
      db
        .select({ id: tasks.id, title: tasks.title, date: tasks.plannedDate, time: tasks.plannedTime })
        .from(tasks)
        // Tomorrow too: shortly before midnight its first appointment can be near.
        .where(and(timed, inArray(tasks.plannedDate, [today, addDays(today, 1)])))
        .orderBy(asc(tasks.plannedDate), asc(tasks.plannedTime)),
      db
        .select({ id: tasks.id, title: tasks.title, since: timeEntries.startedAt })
        .from(timeEntries)
        .innerJoin(tasks, and(eq(tasks.userId, timeEntries.userId), eq(tasks.id, timeEntries.taskId)))
        .where(and(eq(timeEntries.userId, userId), isNull(timeEntries.endedAt)))
        .get(),
    ]);
    const appointments = rows.flatMap(({ id, title, date, time }) => (date && time && id !== running?.id ? [{ id, title, date, time }] : []));
    const due = dueNow({ now, timeZone, choices, appointments, running: running ? { ...running, since: running.since.getTime() } : null });
    if (!isMorning({ now, timeZone, choices }) || !(choices.morning || choices.reminders)) return due;
    const first = appointments.find(({ date }) => date === today) ?? null;
    return [...due, ...dueInMorning(today, choices, { ...(await this.morning(user, today)), first, payDay: user.payDay })];
  }

  private async morning(user: User, today: LocalDate) {
    const { db } = this.database;
    const openOf = (when: SQL) =>
      db
        .select({ tasks: count() })
        .from(tasks)
        .innerJoin(projects, and(eq(projects.userId, tasks.userId), eq(projects.id, tasks.projectId)))
        .where(and(eq(tasks.userId, user.id), isNull(tasks.completedAt), when))
        .get();
    const [planned, late, near, money] = await Promise.all([
      openOf(eq(tasks.plannedDate, today)),
      // As on Today: what belongs to a paused project is not late.
      openOf(and(lt(tasks.plannedDate, today), eq(projects.status, 'active'))!),
      db
        .select({ id: projects.id, name: projects.name, dueDate: projects.dueDate })
        .from(projects)
        .where(and(eq(projects.userId, user.id), eq(projects.status, 'active'), eq(projects.isInbox, false), isNotNull(projects.dueDate)))
        .orderBy(asc(projects.dueDate)),
      moneySigns(db, user, today),
    ]);
    return {
      planned: planned?.tasks ?? 0,
      late: late?.tasks ?? 0,
      projects: near.flatMap(({ id, name, dueDate }) => (dueDate ? [{ id, name, dueDate }] : [])),
      salaryMissing: money.salaryMissing,
    };
  }
}
