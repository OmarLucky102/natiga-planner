import type { Project } from '@life/contract';
import { useText } from '@/i18n';
import { useDayName } from '@/tasks/useDayName';
import { durationText } from '@/ui/durationText';

/** How much was worked on a project, and when last. */
export function WorkFacts({ project: { trackedSeconds, lastActivityDate } }: { project: Project }) {
  const { t, locale } = useText('projects');
  const dayName = useDayName();
  return (
    <>
      {trackedSeconds > 0 && <span>{t('common:tracked', { time: durationText(trackedSeconds, locale) })}</span>}
      <span>{lastActivityDate ? t('lastWorked', { day: dayName(lastActivityDate) }) : t('notWorked')}</span>
    </>
  );
}
