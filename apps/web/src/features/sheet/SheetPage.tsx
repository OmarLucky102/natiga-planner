import { addDays, dateRange, GLASSES, type LocalDate, type SheetText, startOfWeek, type WeekSheet, zLocalDate } from '@life/contract';
import { Lightbulb, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useRef } from 'react';
import { Navigate, useParams } from 'react-router';
import { useMe, useToday } from '@/app/session';
import { usePlanner } from '@/features/week/usePlanner';
import { useTodayInView } from '@/features/week/WeekBoard';
import { WeekTitle } from '@/features/week/WeekTitle';
import { useText } from '@/i18n';
import { useAction, useApi } from '@/lib/data';
import { play, useSounds } from '@/lib/sounds';
import { Button } from '@/ui/Button';
import { ErrorNote } from '@/ui/ErrorNote';
import { IconButton } from '@/ui/IconButton';
import { errorText } from '@/ui/errorText';
import { Placeholder } from '@/ui/Placeholder';
import { Sheet } from '@/ui/Sheet';
import { useToast } from '@/ui/Toasts';
import { CopyTasks } from './CopyTasks';
import { DayCard } from './DayCard';
import { Goals, verdictOf } from './Goals';
import { PaperText } from './PaperText';
import { ScoreMark } from './ScoreMark';
import { percentOf, weekScore } from './scores';
import { useCopies } from './useCopies';

/** The week as a paper planner: a card for every day and one for yourself, and the review at the end. */
export default function SheetPage() {
  const { date } = useParams();
  const today = useToday();
  const { weekStart } = useMe();
  if (date !== undefined && !zLocalDate.safeParse(date).success) return <Navigate to="/week/sheet" replace />;
  const start = startOfWeek(date ?? today, weekStart);
  return (
    <div className="xl:mx-[calc(50%-min(50vw,48rem)+2rem)]">
      <WeekTitle start={start} view="sheet" />
      <Paper key={start} start={start} />
    </div>
  );
}

function Paper({ start }: { start: LocalDate }) {
  const today = useToday();
  const cards = useRef<HTMLDivElement>(null);
  const weekQuery = useApi('week', { params: { date: start } });
  const sheetQuery = useApi('weekSheet', { params: { date: start } });
  // While another week loads, the answer about the week before stays; it must not be written on.
  const week = weekQuery.data?.start === start ? weekQuery.data : undefined;
  const sheet = sheetQuery.data?.start === start ? sheetQuery.data : undefined;
  const planner = usePlanner(week, undefined, undefined);
  const days = dateRange(start, addDays(start, 6));
  const { landing, copy } = useCopies();
  useTodayInView(start, cards, week !== undefined && sheet !== undefined);

  const failed = [weekQuery, sheetQuery].find((query) => query.error);
  const over = addDays(start, 6) < today;

  return (
    <CopyTasks
      tasks={planner.tasks}
      dayOf={(task) => days.find((date) => planner.on(date).includes(task))}
      onTear={() => play('tear')}
      onCopy={(task, date) => void copy(task, date)}
    >
      <div ref={cards}>
        <Sheet className="sm:grid-cols-2 xl:grid-cols-4">
          {failed?.error && (
            <div className="col-span-full"><ErrorNote failure={failed.error} onRetry={() => void failed.refetch()} busy={failed.isFetching} /></div>
          )}
          {sheet && <Result sheet={sheet} over={over} />}
          {!week && !failed && <div className="col-span-full"><Placeholder /></div>}
          {week && days.map((date, index) => (
            <DayCard
              key={date}
              date={date}
              page={sheet?.days[index]}
              tasks={planner.on(date)}
              expected={week.days[index]?.expected ?? []}
              landing={landing.filter((each) => each.date === date)}
            />
          ))}
          {week && sheet && <SelfCare sheet={sheet} over={over} />}
          {week && sheet && <Review sheet={sheet} />}
        </Sheet>
      </div>
    </CopyTasks>
  );
}

/** The mark at the top of the paper. Nobody fills it in. */
function Result({ sheet, over }: { sheet: WeekSheet; over: boolean }) {
  const { t } = useText('sheet');
  const [sounds, setSounds] = useSounds();
  const score = weekScore(sheet.days);
  const water = sheet.days.reduce((sum, day) => sum + day.water, 0);
  const reached = sheet.goals.filter((goal) => ['reached', 'kept'].includes(verdictOf(goal, over)?.text ?? '')).length;
  const any = score.planned + score.extra > 0;
  const percent = Math.round(percentOf(score));
  return (
    <section aria-label={t(over ? 'final' : 'soFar')} className="col-span-full flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-3 py-3 sm:px-4">
      <div className="min-w-0 flex-1 basis-60">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <p className="font-semibold">{t(over ? 'final' : 'soFar')}</p>
          {water > 0 && <p className="text-sm text-soft">{t('waterWeek', { done: water, total: GLASSES * 7 })}</p>}
          {sheet.goals.length > 0 && <p className="text-sm text-soft">{t('goalsWeek', { done: reached, total: sheet.goals.length })}</p>}
        </div>
        {any ? (
          <div className="mt-2 flex items-center gap-3">
            <div aria-hidden className="h-2.5 flex-1 overflow-hidden rounded-full bg-sunk">
              <div className="h-full rounded-full bg-green transition-[width] duration-400 ease-out" style={{ width: `${percent}%` }} />
            </div>
            <bdi dir="ltr" className="text-lg font-bold">{percent}%</bdi>
          </div>
        ) : <p className="text-sm text-soft">{t('noScore')}</p>}
        {!over && (
          <div className="flex items-center gap-1 text-sm text-soft">
            <p>{t('copyHint')}</p>
            <IconButton icon={sounds ? Volume2 : VolumeX} label={t('common:sounds')} aria-pressed={sounds} onClick={() => setSounds(!sounds)} />
          </div>
        )}
      </div>
      {any && <ScoreMark score={score} graded={over} big />}
    </section>
  );
}

function useSaveSheet(start: LocalDate, sheet: WeekSheet) {
  const { mutateAsync } = useAction('saveWeekSheet', { scope: { id: `sheet ${start}` } });
  return (part: SheetText) => ({ stored: sheet[part], send: (text: string | null) => mutateAsync({ params: { date: start }, body: { [part]: text } }) });
}

function SelfCare({ sheet, over }: { sheet: WeekSheet; over: boolean }) {
  const { t } = useText('sheet');
  const toast = useToast();
  const { start, goals, before } = sheet;
  const text = useSaveSheet(start, sheet);
  const repeat = useAction('repeatWeekGoals', { onError: (failure) => toast({ text: errorText(failure) }) });
  return (
    <section aria-label={t('selfCare')} className="flex flex-col">
      <div className="flex min-h-14 items-center border-b border-line bg-pen/12 px-3 sm:px-4"><h2 className="text-lg font-bold text-pen">{t('selfCare')}</h2></div>
      {goals.length === 0 && before.goals > 0 && (
        <div className="px-3 pt-3 sm:px-4">
          <Button size="sm" look="pen" icon={RotateCcw} busy={repeat.isPending} onClick={() => repeat.mutate({ params: { date: start } })}>{t('repeatGoals')}</Button>
        </div>
      )}
      <Goals kind="exercise" goals={goals} start={start} over={over} />
      <Goals kind="care" goals={goals} start={start} over={over} />
      <PaperText label={t('gratitude')} {...text('gratitude')} className="mt-auto pt-3 pb-4" />
    </section>
  );
}

/** The back of the paper. */
function Review({ sheet }: { sheet: WeekSheet }) {
  const { t } = useText('sheet');
  const today = useToday();
  const { start, goals, before } = sheet;
  const text = useSaveSheet(start, sheet);
  return (
    <>
      <section aria-label={t('kind.challenge')} className="col-span-full pb-3">
        <Goals kind="challenge" goals={goals} start={start} over={addDays(start, 6) < today} />
      </section>
      <section aria-label={t('review')} className="col-span-full pb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-3 sm:px-4">
          <h2 className="font-semibold">{t('review')}</h2>
          <p className="text-sm text-soft">{t('reviewHint')}</p>
        </div>
        {before.lessons && (
          <div className="mx-3 mb-4 flex gap-2 rounded-control bg-marker px-3 py-2 sm:mx-4">
            <Lightbulb aria-hidden className="mt-1 size-4 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold">{t('lastLessons')}</p>
              <p dir="auto" className="font-hand [overflow-wrap:anywhere] whitespace-pre-line">{before.lessons}</p>
            </div>
          </div>
        )}
        <div className="grid gap-y-4 lg:grid-cols-3">
          <PaperText label={t('good')} {...text('good')} rows={4} />
          <PaperText label={t('bad')} {...text('bad')} rows={4} />
          <PaperText label={t('lessons')} {...text('lessons')} rows={4} />
        </div>
      </section>
    </>
  );
}
