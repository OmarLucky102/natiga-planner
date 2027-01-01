import { z } from 'zod';
import { zInstant, zTime } from './common.js';

/** What a notice can be about. Each can be turned off on its own. */
const zNoticeChoices = z.object({
  /** An appointment that starts soon. */
  appointments: z.boolean(),
  /** What the day holds, at `morningTime`. */
  morning: z.boolean(),
  /** A timer that was probably forgotten. */
  timer: z.boolean(),
  /** A project that is due soon, and a salary that is not written down. Also at `morningTime`. */
  reminders: z.boolean(),
  morningTime: zTime,
});
export type NoticeChoices = z.infer<typeof zNoticeChoices>;
export type NoticeKind = Exclude<keyof NoticeChoices, 'morningTime'>;

export const zNoticeSettings = zNoticeChoices.extend({
  /** What a browser needs to let this server, and no other, send to it. */
  publicKey: z.string(),
  /** When the server last looked for something to tell. Null: never, so nothing arrives on its own yet. */
  checkedAt: zInstant.nullable(),
});
export type NoticeSettings = z.infer<typeof zNoticeSettings>;
export const zSaveNoticeSettings = zNoticeChoices.partial();

const zEndpoint = z.url({ protocol: /^https$/ }).max(2000);
/** One browser on one device, as the browser itself describes it. */
export const zDevice = z.object({ endpoint: zEndpoint, keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }) });
export const zDeviceEndpoint = z.object({ endpoint: zEndpoint });

/** What is sent to a device, and read by `apps/web/public/sw.js`. */
export interface Notice {
  title: string;
  body: string;
  /** The screen that pressing it opens. */
  url: string;
  /** A newer one with the same tag takes its place. */
  tag: string;
  lang: string;
}
