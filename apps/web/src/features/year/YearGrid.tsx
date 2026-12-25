import { addDays, type LocalDate, type Year } from '@life/contract';
import { type KeyboardEvent, useMemo, useRef, useState } from 'react';
import { useText } from '@/i18n';
import { CELL_LOOK } from './dayLook';
import { dayWords } from './dayWords';
import { MonthView } from './MonthView';
import { useDayCursor } from './useDayCursor';
import { useWide } from './useWide';
import { WeeksGrid } from './WeeksGrid';

interface YearGridProps {
  year: Year;
  selected?: LocalDate;
  onSelect: (date: LocalDate) => void;
}

const dayOf = (target: EventTarget) =>
  target instanceof Element ? target.closest<HTMLElement>('[data-day]')?.dataset.day : undefined;

/** Every day of a year. Pressing one, or Enter on it, calls `onSelect`. Brings its own legend, not its own padding. */
export function YearGrid({ year, selected, onSelect }: YearGridProps) {
  const { t, locale } = useText('year');
  const wide = useWide();
  const grid = useRef<HTMLDivElement>(null);
  const cursor = useDayCursor(year, selected, grid);
  const { active } = cursor;
  const [pointed, setPointed] = useState<LocalDate>();
  const labels = useMemo(
    () => new Map(year.days.map((day) => [day.date, dayWords(day, year.today, t, locale)])),
    [year, t, locale],
  );

  function onKeyDown(event: KeyboardEvent) {
    if (!dayOf(event.target) || event.altKey || event.ctrlKey || event.metaKey) return;
    // A step sideways is a week in the wide grid and a day in the month, and goes with the reading direction.
    const [sideways, down] = wide ? [7, 1] : [1, 7];
    const [forward, back] = locale === 'ar' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft'];
    const shown = wide ? year.days : year.days.filter(({ date }) => date.startsWith(active.slice(0, 7)));
    const targets: Record<string, LocalDate | undefined> = {
      [forward]: addDays(active, sideways),
      [back]: addDays(active, -sideways),
      ArrowDown: addDays(active, down),
      ArrowUp: addDays(active, -down),
      Home: shown[0]?.date,
      End: shown.at(-1)?.date,
    };
    const target = targets[event.key];
    if (!target) return;
    event.preventDefault();
    cursor.focus(target);
  }

  return (
    <div>
      <div
        ref={grid}
        onKeyDown={onKeyDown}
        onClick={(event) => {
          const date = dayOf(event.target);
          if (date) onSelect(date);
        }}
        onFocus={(event) => {
          const date = dayOf(event.target);
          if (date) cursor.show(date);
          setPointed(date);
        }}
        onBlur={() => setPointed(undefined)}
        onPointerOver={(event) => setPointed((before) => dayOf(event.target) ?? before)}
        onPointerLeave={() => setPointed(undefined)}
      >
        {wide
          ? <WeeksGrid year={year} labels={labels} active={active} selected={selected} />
          : <MonthView year={year} labels={labels} active={active} selected={selected} onShow={cursor.show} />}
      </div>
      <p data-testid="day-line" className="mt-3 min-h-6 text-sm">
        {(pointed && labels.get(pointed)) ?? <span className="text-soft">{t('hint')}</span>}
      </p>
      <ul aria-label={t('legend.label')} className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-soft">
        {(['shade1', 'shade2', 'shade3', 'shade4', 'missed', 'rest'] as const).map((tone) => (
          <li key={tone} className="inline-flex items-center gap-1.5">
            <span aria-hidden className={`size-3.5 shrink-0 rounded-cell ${CELL_LOOK[tone]}`} />
            {t(`legend.${tone}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}
