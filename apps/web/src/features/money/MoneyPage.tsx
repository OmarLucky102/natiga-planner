import {
  addDays, daysBetween, type LocalDate, type Money, type MoneyEntry, type MoneyMonth, payMonth, zLocalDate,
} from '@life/contract';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, Settings2, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { useMe, useToday } from '@/app/session';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { formatDay, formatDayLong } from '@/lib/format';
import { smoothList } from '@/lib/motion';
import { Button, buttonStyle } from '@/ui/Button';
import { EmptyNote } from '@/ui/EmptyNote';
import { ErrorNote } from '@/ui/ErrorNote';
import { PageTitle } from '@/ui/PageTitle';
import { Placeholder } from '@/ui/Placeholder';
import { Sheet, SheetPart } from '@/ui/Sheet';
import { useAmountText } from './amounts';
import { EntryDialog } from './EntryDialog';
import { EntryForm } from './EntryForm';
import { SetupDialog } from './SetupDialog';

type Start = Partial<MoneyEntry> & { date: LocalDate };

/** A money month: from one payday to the day before the next. */
export default function MoneyPage() {
  const { t } = useText('money');
  const { date } = useParams();
  const today = useToday();
  const { payDay } = useMe();
  const known = date === undefined || zLocalDate.safeParse(date).success;
  const { start } = payMonth(payDay, known ? date ?? today : today);
  const query = useApi('money', { params: { date: start } });
  const [open, setOpen] = useState<Start>();
  const [setup, setSetup] = useState(false);
  if (!known) return <Navigate to="/money" replace />;
  const money = query.data;

  return (
    <>
      <PageTitle title={t('title')}>
        <Button size="sm" icon={Settings2} onClick={() => setSetup(true)} disabled={!money}>{t('setup')}</Button>
      </PageTitle>
      <MonthSteps start={start} />
      <Sheet>
        {query.error && <ErrorNote failure={query.error} onRetry={() => void query.refetch()} busy={query.isFetching} />}
        {!money && !query.error && <Placeholder lines={5} />}
        {money && <Month key={money.start} money={money} onOpen={setOpen} />}
      </Sheet>
      {money && open && <EntryDialog start={open} categories={money.categories} onClose={() => setOpen(undefined)} />}
      {money && setup && <SetupDialog categories={money.categories} onClose={() => setSetup(false)} />}
    </>
  );
}

function useRangeText() {
  const { t, locale } = useText('money');
  const today = useToday();
  const name = (date: LocalDate) =>
    formatDay(date, locale, { day: 'numeric', month: 'long', year: date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' });
  return ({ start, end }: { start: LocalDate; end: LocalDate }) => t('range', { from: name(start), to: name(end) });
}

function MonthSteps({ start }: { start: LocalDate }) {
  const { t } = useText('money');
  const { payDay } = useMe();
  const today = useToday();
  const rangeText = useRangeText();
  const month = payMonth(payDay, start);
  const before = payMonth(payDay, addDays(start, -1)).start;
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
      <p className="font-semibold">{rangeText(month)}</p>
      <nav aria-label={t('move')} className="flex gap-2">
        <Link to={`/money/${before}`} aria-label={t('previous')} title={t('previous')} className={buttonStyle('quiet', 'sm')}>
          <ChevronLeft aria-hidden className="size-4 rtl:-scale-x-100" />
        </Link>
        {(today < month.start || today > month.end) && <Link to="/money" className={buttonStyle('quiet', 'sm')}>{t('thisMonth')}</Link>}
        <Link to={`/money/${addDays(month.end, 1)}`} aria-label={t('next')} title={t('next')} className={buttonStyle('quiet', 'sm')}>
          <ChevronRight aria-hidden className="size-4 rtl:-scale-x-100" />
        </Link>
      </nav>
    </div>
  );
}

function Month({ money, onOpen }: { money: Money; onOpen: (start: Start) => void }) {
  const { t } = useText('money');
  const amountText = useAmountText();
  const { today, start, end } = money;
  const isNow = start <= today && today <= end;
  /** New ones go on today, or on the nearest day of another month. */
  const day = today < start ? start : today > end ? end : today;

  return (
    <>
      <Left money={money} isNow={isNow} onOpen={onOpen} />
      {!money.hasSalary && isNow && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-4">
          <p>{t('salaryAsk')}</p>
          <Button onClick={() => onOpen({ kind: 'salary', amount: money.lastSalary ?? undefined, date: day })}>
            {t('salaryAdd')}{money.lastSalary !== null && ` (${amountText(money.lastSalary)})`}
          </Button>
        </div>
      )}
      <Sums money={money} />
      <SheetPart title={t('addTitle')}>
        <div className="px-3 pt-2 pb-4 sm:px-4"><EntryForm start={{ date: day }} categories={money.categories} /></div>
      </SheetPart>
      <Categories money={money} />
      <Entries money={money} onOpen={onOpen} />
      <Months money={money} />
    </>
  );
}

function Left({ money, isNow, onOpen }: { money: Money; isNow: boolean; onOpen: (start: Start) => void }) {
  const { t } = useText('money');
  const amountText = useAmountText();
  const { left, carried, saved, today, end } = money;
  // Today still has to be paid for, so it counts too.
  const days = daysBetween(today, end) + 1;
  return (
    <section className="px-3 py-4 sm:px-4">
      <h2 className="text-soft">{t(isNow ? 'leftNow' : 'leftThen')}</h2>
      <p className="text-4xl leading-tight font-bold"><bdi>{amountText(left)}</bdi></p>
      {left < 0 && (
        <p className="flex items-center gap-1 font-semibold"><TriangleAlert aria-hidden className="size-4 shrink-0" />{t('over')}</p>
      )}
      {isNow && (
        <p>
          {t('daysLeft', { count: days })}
          {left > 0 && ` ${t('perDay', { amount: amountText(Math.floor(left / days / 100) * 100) })}`}
        </p>
      )}
      {carried !== 0 && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-soft">
          {t(carried > 0 ? 'carried' : 'carriedDebt', { amount: amountText(Math.abs(carried)) })}
          {isNow && carried > 0 && left > 0 && saved < carried && (
            <Button size="sm" onClick={() => onOpen({ kind: 'saving', amount: Math.min(carried - Math.max(saved, 0), left), date: today })}>{t('carriedToSaving')}</Button>
          )}
        </p>
      )}
    </section>
  );
}

function Sums({ money }: { money: Money }) {
  const { t } = useText('money');
  const amountText = useAmountText();
  const percent = (part: number) => Math.round((part / money.income) * 100);
  return (
    <dl className="grid grid-cols-2 sm:grid-cols-4">
      {(['income', 'spent', 'saved', 'invested'] as const).map((name) => (
        <div key={name} className="px-3 py-3 sm:px-4">
          <dt className="text-sm text-soft">{t(name)}</dt>
          <dd className="text-lg font-semibold"><bdi>{amountText(money[name])}</bdi></dd>
          {name !== 'income' && money.income > 0 && <dd className="text-sm text-soft">{t('ofIncome', { percent: percent(money[name]) })}</dd>}
        </div>
      ))}
    </dl>
  );
}

function Categories({ money }: { money: Money }) {
  const { t } = useText('money');
  const amountText = useAmountText();
  const known = money.categories.reduce((sum, { spent }) => sum + spent, 0);
  const rows = [
    ...money.categories.filter(({ spent, monthlyLimit }) => spent > 0 || monthlyLimit !== null),
    ...(money.spent > known ? [{ id: 'none', name: t('noCategory'), monthlyLimit: null, spent: money.spent - known }] : []),
  ].sort((a, b) => b.spent - a.spent);
  if (rows.length === 0) return null;
  return (
    <SheetPart title={t('whereSpent')}>
      <ul className="grid gap-3 px-3 pt-1 pb-4 sm:px-4">
        {rows.map(({ id, name, monthlyLimit, spent }) => {
          const over = monthlyLimit !== null && spent > monthlyLimit;
          // Against its own limit, or against everything spent.
          const part = Math.min(1, spent / (monthlyLimit ?? Math.max(money.spent, 1)));
          return (
            <li key={id}>
              <div className="flex flex-wrap justify-between gap-x-3">
                <bdi>{name}</bdi>
                <span className={clsx(over && 'font-semibold')}>
                  {monthlyLimit === null ? amountText(spent) : t('ofLimit', { spent: amountText(spent), limit: amountText(monthlyLimit) })}
                </span>
              </div>
              <div aria-hidden className="mt-1 h-2 bg-sunk"><div className={clsx('h-full', over ? 'bg-high' : 'bg-normal')} style={{ width: `${part * 100}%` }} /></div>
              {over && (
                <p className="flex items-center gap-1 text-sm font-semibold">
                  <TriangleAlert aria-hidden className="size-4 shrink-0" />{t('overLimit', { amount: amountText(spent - monthlyLimit) })}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </SheetPart>
  );
}

function Entries({ money, onOpen }: { money: Money; onOpen: (start: Start) => void }) {
  const { t, locale } = useText('money');
  const amountText = useAmountText();
  const days = [...new Set(money.entries.map((entry) => entry.date))];
  const nameOf = (id: string | null) => money.categories.find((category) => category.id === id)?.name;
  return (
    <SheetPart title={t('entries')}>
      {days.length === 0 && <EmptyNote>{t('empty')}</EmptyNote>}
      {days.map((day) => (
        <section key={day}>
          <h3 className="px-3 pt-3 pb-1 text-sm text-soft sm:px-4">{formatDayLong(day, locale)}</h3>
          <ul ref={smoothList} className="divide-y divide-dashed divide-line">
            {money.entries.filter((entry) => entry.date === day).map((entry) => {
              const { id, kind, amount, note, categoryId } = entry;
              const kindName = `${t(`kinds.${kind}`)}${amount < 0 ? ` (${t('takenOut')})` : ''}`;
              const what = note ?? nameOf(categoryId) ?? kindName;
              const more = [kind === 'expense' ? undefined : kindName, nameOf(categoryId)].filter((text) => text && text !== what);
              const comesIn = kind === 'salary' || kind === 'income' || amount < 0;
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-label={t('edit', { what, amount: amountText(Math.abs(amount)) })}
                    onClick={() => onOpen(entry)}
                    className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-start -outline-offset-2 hover:bg-sunk sm:px-4"
                  >
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <bdi>{what}</bdi>
                      {more.length > 0 && <span className="block text-sm text-soft">{more.join(locale === 'ar' ? '، ' : ', ')}</span>}
                    </span>
                    <span className={clsx('shrink-0', comesIn && 'font-semibold')}><bdi dir="ltr">{comesIn ? '+' : '−'}</bdi> <bdi>{amountText(Math.abs(amount))}</bdi></span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </SheetPart>
  );
}

function Months({ money }: { money: Money }) {
  const { t, locale } = useText('money');
  const amountText = useAmountText();
  const { months, totals } = money;
  if (months.length === 0) return null;
  const short = (date: LocalDate) => formatDay(date, locale, { day: 'numeric', month: 'short', year: '2-digit' });
  const left = ({ income, spent, saved, invested }: MoneyMonth) => income - spent - saved - invested;
  return (
    <SheetPart title={t('months')}>
      <p className="flex flex-wrap gap-x-6 px-3 sm:px-4">
        <span>{t('totalSaved')}: <strong>{amountText(totals.saved)}</strong></span>
        <span>{t('totalInvested')}: <strong>{amountText(totals.invested)}</strong></span>
      </p>
      <div className="overflow-x-auto px-3 pt-2 pb-4 sm:px-4">
        <table className="w-full min-w-[34rem] text-start text-sm">
          <thead className="text-soft">
            <tr>
              {['month', 'income', 'spent', 'saved', 'invested', 'left'].map((name) => <th key={name} scope="col" className="py-2 pe-3 text-start font-medium">{t(name)}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-dashed divide-line">
            {months.map((month) => (
              <tr key={month.start}>
                <th scope="row" className="py-2 pe-3 text-start font-medium">
                  <Link to={`/money/${month.start}`} className="underline underline-offset-4">{short(month.start)}</Link>
                </th>
                {[month.income, month.spent, month.saved, month.invested, left(month)].map((amount, index) => (
                  <td key={index} className="py-2 pe-3 whitespace-nowrap"><bdi>{amountText(amount)}</bdi></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SheetPart>
  );
}
