import { z } from 'zod';

export const zId = z.uuid();
export const zLocalDate = z.iso.date();
/** Clock time of a day, `09:30`. */
export const zTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
/** UTC instant, always with a trailing `Z`. */
export const zInstant = z.iso.datetime();
export const zTitle = z.string().trim().min(1).max(200);
export const zNote = z.string().trim().max(5000);
/** Only http(s): these are rendered as clickable links. */
export const zUrl = z.url({ protocol: /^https?$/ }).max(2000);
export const zTimeZone = z.string().max(64).refine(isTimeZone, { message: 'Unknown time zone' });
export const zLocale = z.enum(['ar', 'en']);
/** No green or red: in this app those only ever mean done and late. */
export const zAreaColor = z.enum(['blue', 'violet', 'amber', 'teal', 'slate', 'brown', 'pink']);

export type Locale = z.infer<typeof zLocale>;
export type AreaColor = z.infer<typeof zAreaColor>;

export const zIdParams = z.object({ id: zId });

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const ERROR_CODES = [
  'VALIDATION',
  'UNAUTHENTICATED',
  'INVALID_CREDENTIALS',
  'REGISTRATION_CLOSED',
  'SETUP_CODE_INVALID',
  'WRONG_PASSWORD',
  'RATE_LIMITED',
  'FORBIDDEN_ORIGIN',
  'NOT_FOUND',
  'AREA_NAME_TAKEN',
  'AREA_NOT_EMPTY',
  'CATEGORY_NAME_TAKEN',
  'LABEL_NAME_TAKEN',
  'INBOX_PROTECTED',
  'NOT_A_COURSE',
  'ENTRY_OVERLAP',
  'ENTRY_IN_FUTURE',
  'NOTICE_NOT_SENT',
  'INTERNAL',
] as const;

export const zApiError = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    /** Field path to message; only with `VALIDATION`. */
    fields: z.record(z.string(), z.string()).optional(),
  }),
});
export type ApiError = z.infer<typeof zApiError>;
export type ErrorCode = (typeof ERROR_CODES)[number];
