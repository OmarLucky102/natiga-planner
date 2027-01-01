import type { Day } from '@life/contract';
import { Waypoints } from 'lucide-react';
import { Link } from 'react-router';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { buttonStyle } from '@/ui/Button';
import { brainPath } from './dots';
import { IdeaList } from './IdeaList';

/** What was thought and written on a day, beside what was done on it. */
export function DayIdeas({ day }: { day: Pick<Day, 'date' | 'note'> }) {
  const { t } = useText('brain');
  const query = useApi('listIdeas', { query: { date: day.date } });
  // Another day is on its way: what was written on the one before must not pass for it.
  const ideas = query.isPlaceholderData ? [] : query.data?.ideas ?? [];
  return (
    <>
      {day.note && (
        <section className="px-4 py-3">
          <h3 className="text-sm font-semibold text-soft">{t('dayNote')}</h3>
          <p dir="auto" className="font-hand leading-7 [overflow-wrap:anywhere] whitespace-pre-line">{day.note}</p>
        </section>
      )}
      {ideas.length > 0 && (
        <section className="pt-3">
          <h3 className="px-4 text-sm font-semibold text-soft">{t('ideas')}</h3>
          <IdeaList ideas={ideas} />
        </section>
      )}
      <div className="px-4 py-3">
        <Link to={brainPath({ kind: 'day', id: day.date })} className={buttonStyle('quiet', 'sm')}><Waypoints aria-hidden className="size-4" />{t('dayInBrain')}</Link>
      </div>
    </>
  );
}
