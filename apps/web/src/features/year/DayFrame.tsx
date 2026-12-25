import { addDays, type LocalDate } from '@life/contract';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { type ReactNode, type RefObject, useEffect, useId, useRef } from 'react';
import { useText } from '@/i18n';
import { formatDayLong } from '@/lib/format';
import { Dialog } from '@/ui/Dialog';
import { IconButton } from '@/ui/IconButton';
import { DayDetails } from './DayDetails';
import { isYear, type YearFilter } from './useYearAddress';

interface DayFrameProps {
  date: LocalDate;
  filter: YearFilter;
  wide: boolean;
  onStep: (date: LocalDate) => void;
  onClose: () => void;
  onShowAll: () => void;
  /** The day's cell, for closing the sheet on a phone. */
  returnFocus: RefObject<HTMLElement | null>;
}

/** One day: under the grid where there is room, and as a sheet from the bottom on phones. */
export function DayFrame({ date, filter, wide, onStep, onClose, onShowAll, returnFocus }: DayFrameProps) {
  const { locale } = useText('year');
  const title = formatDayLong(date, locale);
  const details = <DayDetails date={date} filter={filter} onShowAll={onShowAll} />;

  if (wide) return <Panel date={date} title={title} onStep={onStep} onClose={onClose}>{details}</Panel>;
  return (
    <Dialog open onOpenChange={onClose} title={title} returnFocus={returnFocus}>
      <div className="-mx-4 border-t border-line">
        <div className="flex justify-between px-2"><Steps date={date} onStep={onStep} /></div>
        {details}
      </div>
    </Dialog>
  );
}

interface PanelProps extends Pick<DayFrameProps, 'date' | 'onStep' | 'onClose'> {
  title: string;
  children: ReactNode;
}

function Panel({ date, title, onStep, onClose, children }: PanelProps) {
  const { t } = useText('year');
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);

  // Pressing a day leads to what it opened. Opened from an address, it does not take the focus.
  useEffect(() => {
    if (document.activeElement?.matches('[data-day]')) heading.current?.focus();
  }, [date]);

  return (
    <section aria-labelledby={id}>
      <div className="flex items-center gap-1 px-4 pt-3">
        <h2 id={id} ref={heading} tabIndex={-1} className="me-auto text-xl leading-snug font-bold">{title}</h2>
        <Steps date={date} onStep={onStep} />
        <IconButton icon={X} label={t('common:close')} onClick={onClose} />
      </div>
      {children}
    </section>
  );
}

function Steps({ date, onStep }: Pick<DayFrameProps, 'date' | 'onStep'>) {
  const { t } = useText('year');
  const [previous, next] = [addDays(date, -1), addDays(date, 1)];
  const exists = (day: LocalDate) => isYear(Number(day.slice(0, 4)));
  return (
    <>
      <IconButton icon={ChevronLeft} flip label={t('details.previous')} disabled={!exists(previous)} onClick={() => onStep(previous)} />
      <IconButton icon={ChevronRight} flip label={t('details.next')} disabled={!exists(next)} onClick={() => onStep(next)} />
    </>
  );
}
