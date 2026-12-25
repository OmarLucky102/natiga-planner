import { z } from 'zod';
import { zId, zLocale, zTimeZone } from './common.js';

export const zEmail = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const zNewPassword = z.string().min(10).max(200);
export const zWeekStart = z.number().int().min(0).max(6);
export const zDayMinutes = z.number().int().min(1).max(1440).nullable();
export const zPayDay = z.number().int().min(1).max(31);
export const zDisplayName = z.string().trim().min(1).max(80);

export const zUser = z.object({
  id: zId,
  email: z.string(),
  displayName: z.string(),
  locale: zLocale,
  timeZone: z.string(),
  /** 0 = Sunday … 6 = Saturday. */
  weekStart: zWeekStart,
  /** How much planned work fits in a day. Null: days are never called too full. */
  dayMinutes: zDayMinutes,
  /** The day of the month the salary comes. Money is counted from one to the next. */
  payDay: zPayDay,
});
export type User = z.infer<typeof zUser>;

export const zAuthStatus = z.object({
  /** True until the single account exists. */
  registrationOpen: z.boolean(),
  setupCodeRequired: z.boolean(),
});

export const zRegister = z.object({
  email: zEmail,
  password: zNewPassword,
  displayName: zDisplayName,
  locale: zLocale.default('ar'),
  timeZone: zTimeZone,
  setupCode: z.string().max(200).optional(),
});

export const zLogin = z.object({ email: zEmail, password: z.string().min(1).max(200) });

export const zUpdateMe = z
  .object({ displayName: zDisplayName, locale: zLocale, timeZone: zTimeZone, weekStart: zWeekStart, dayMinutes: zDayMinutes, payDay: zPayDay })
  .partial();

export const zChangePassword = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: zNewPassword,
});
