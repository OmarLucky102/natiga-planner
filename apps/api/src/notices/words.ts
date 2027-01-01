import type { Locale, Notice } from '@life/contract';
import type { Due } from './due.js';

/* The only words the server says to the person itself: a notice is read while the app is closed. */

const clock = (time: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' }).format(new Date(`2000-01-01T${time}:00Z`));

/** «مهمة», «مهمتين», «3 مهام», «11 مهمة». */
function tasksAr(count: number): string {
  if (count === 1) return 'مهمة واحدة';
  if (count === 2) return 'مهمتين';
  const rest = count % 100;
  return `${count} ${rest >= 3 && rest <= 10 ? 'مهام' : 'مهمة'}`;
}
const tasksEn = (count: number) => `${count} ${count === 1 ? 'task' : 'tasks'}`;
const hoursAr = (hours: number) => (hours <= 10 ? `${hours} ساعات` : `${hours} ساعة`);
/** Keeps a name from turning the words around it the other way. */
const name = (text: string) => `\u2068${text}\u2069`;
const DUE_AR: Record<number, string> = { 0: 'لازم يخلص النهارده', 1: 'لازم يخلص بكرة', 3: 'فاضل له 3 أيام' };
const DUE_EN: Record<number, string> = { 0: 'Due today', 1: 'Due tomorrow', 3: 'Due in 3 days' };

export function noticeOf(due: Due, locale: Locale): Notice {
  const ar = locale === 'ar';
  const tag = 'id' in due ? `${due.kind} ${due.id}` : due.kind;
  const notice = (title: string, body: string, url: string): Notice => ({ title, body, url, tag, lang: locale });
  switch (due.kind) {
    case 'appointment':
      return notice(due.title, ar ? `ميعادك الساعة ${clock(due.time, locale)}` : `Your appointment is at ${clock(due.time, locale)}`, `/tasks/${due.id}`);
    case 'timer':
      return ar
        ? notice('المؤقت لسه شغّال؟', `${name(due.title)} شغّالة بقالها ${hoursAr(due.hours)}. لو نسيتها، وقّفها.`, '/')
        : notice('Is the timer still running?', `${name(due.title)} has been running for ${due.hours} hours. Stop it if you forgot.`, '/');
    case 'morning': {
      const { planned, late, first } = due;
      const parts = ar
        ? [planned > 0 && `عندك ${tasksAr(planned)}`, late > 0 && `متأخر ${tasksAr(late)}`, first && `أول ميعاد ${clock(first.time, locale)}: ${name(first.title)}`]
        : [planned > 0 && `${tasksEn(planned)} today`, late > 0 && `${tasksEn(late)} late`, first && `first appointment at ${clock(first.time, locale)}: ${name(first.title)}`];
      return notice(ar ? 'صباح الخير، ده يومك' : 'Good morning, here is your day', parts.filter(Boolean).join(ar ? '، ' : ', '), '/');
    }
    case 'project':
      return notice(due.name, (ar ? DUE_AR : DUE_EN)[due.days] ?? '', `/projects/${due.id}`);
    case 'salary':
      return ar ? notice('المرتب نزل؟', 'لسه ما سجّلتوش في الفلوس.', '/money') : notice('Has the salary come?', 'It is not written down in Money yet.', '/money');
  }
}

export const testNotice = (locale: Locale): Notice =>
  locale === 'ar'
    ? { title: 'الإشعارات شغّالة', body: 'هتوصلك هنا حتى والبرنامج مقفول.', url: '/settings', tag: 'test', lang: locale }
    : { title: 'Notifications work', body: 'They arrive here even when the app is closed.', url: '/settings', tag: 'test', lang: locale };
