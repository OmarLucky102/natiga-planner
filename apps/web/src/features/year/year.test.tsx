import { addDays, type Day, type DaySummary, dateRange, type Project, type RequestOf, type Task, type Year } from '@life/contract';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aTask, aUser, anId, fakeApi, refuse, renderScreen } from '@/app/testing';
import { setLocale } from '@/i18n';
import { YearGrid } from './YearGrid';
import YearPage from './YearPage';

// Tuesday 14 September 2027, noon in Cairo.
const TODAY = '2027-09-14';
beforeEach(() => { vi.useFakeTimers({ now: new Date(`${TODAY}T09:00:00Z`), toFake: ['Date'] }); });
const onPhone = () => vi.stubGlobal('innerWidth', 360);

function aYear(year = 2027, days: Record<string, Partial<DaySummary>> = {}, totals: Partial<Year['totals']> = {}): Year {
  return {
    year,
    today: TODAY,
    days: dateRange(`${year}-01-01`, `${year}-12-31`).map((date) => ({
      date,
      state: date > TODAY ? 'future' : date === TODAY ? 'open' : 'rest',
      trackedSeconds: 0, doneCount: 0, plannedCount: 0,
      ...days[date],
    })),
    totals: { trackedSeconds: 0, doneCount: 0, activeDays: 0, missedDays: 0, longestStreak: 0, currentStreak: 0, ...totals },
  };
}
const aDay = (date: string, parts: Partial<Day> = {}): Day => ({
  date, state: 'rest', trackedSeconds: 0, doneCount: 0, plannedCount: 0, groups: [], untouched: [], note: null, ...parts,
});

const course = { id: anId(801), name: 'كورس React', kind: 'course', isInbox: false, color: 'violet' } as const;
const site = { id: anId(802), name: 'موقع الشغل', kind: 'project', isInbox: false, color: 'blue' } as const;
const aProject = (parts: Pick<Project, 'id' | 'name' | 'kind' | 'color'> & Partial<Project>): Project => ({
  isInbox: false, area: { id: anId(700), name: 'شغل', color: 'blue' }, status: 'active', note: null, url: null,
  startDate: null, dueDate: null, completedAt: null, createdAt: '2027-01-01T00:00:00Z',
  totalTasks: 1, doneTasks: 0, trackedSeconds: 0, lastActivityDate: null, labels: [], ...parts,
});
const projects = [aProject(site), aProject({ ...course, url: 'https://example.com/react' })];

const cell = (name: string | RegExp) => screen.findByRole('gridcell', { name });
const dateOf = (element: Element | null) => element?.getAttribute('data-day');

describe('the grid', () => {
  function Grid({ year = aYear(), start }: { year?: Year; start?: string }) {
    const [selected, select] = useState(start);
    return <><YearGrid year={year} selected={selected} onSelect={select} /><output>{selected}</output></>;
  }

  it('says of each day what happened in it', async () => {
    const year = aYear(2027, {
      '2027-09-07': { state: 'active', trackedSeconds: 12_000, doneCount: 4 },
      '2027-09-08': { state: 'active', trackedSeconds: 20 },
      '2027-09-09': { state: 'active', doneCount: 1 },
      '2027-09-10': { state: 'missed', plannedCount: 2 },
      '2027-09-20': { state: 'future', plannedCount: 2 },
    });
    renderScreen(<Grid year={year} />);
    expect(await cell('الثلاثاء 7 سبتمبر، 3 س 20 د، خلصت 4 مهام')).toBeInTheDocument();
    expect(await cell('الأربعاء 8 سبتمبر، أقل من دقيقة')).toBeInTheDocument();
    expect(await cell('الخميس 9 سبتمبر، خلصت مهمة')).toBeInTheDocument();
    expect(await cell('الجمعة 10 سبتمبر، كان فيه خطة وماتعملش منها حاجة')).toBeInTheDocument();
    expect(await cell('الثلاثاء 14 سبتمبر، النهارده، لسه مفيش حاجة اتعملت')).toHaveAttribute('aria-current', 'date');
    expect(await cell('الاثنين 20 سبتمبر، مهمتين في الخطة')).toBeInTheDocument();
    expect(screen.getAllByRole('gridcell')).toHaveLength(365);
  });

  it('puts the days in rows that start on the chosen weekday', async () => {
    // 1 January 2027 is a Friday.
    const { unmount } = renderScreen(<Grid />, { user: aUser({ weekStart: 6 }) });
    await cell(/ 1 يناير/);
    const firstOf = (row: number) => dateOf(screen.getAllByRole('row')[row]?.querySelector('[data-day]') ?? null);
    expect([firstOf(0), firstOf(6)]).toEqual(['2027-01-02', '2027-01-01']);
    unmount();
    renderScreen(<Grid />, { user: aUser({ weekStart: 1 }) });
    await cell(/ 1 يناير/);
    expect([firstOf(0), firstOf(4)]).toEqual(['2027-01-04', '2027-01-01']);
  });

  it('is one tab stop, on today, and moves by day and by week in the reading direction', async () => {
    renderScreen(<Grid />);
    await cell(/ 14 سبتمبر/);
    await userEvent.tab();
    expect(dateOf(document.activeElement)).toBe(TODAY);
    const press = async (key: string) => {
      await userEvent.keyboard(`{${key}}`);
      return dateOf(document.activeElement);
    };
    expect(await press('ArrowDown')).toBe('2027-09-15');
    expect(await press('ArrowUp')).toBe(TODAY);
    // Right to left: the next week is on the left.
    expect(await press('ArrowLeft')).toBe('2027-09-21');
    expect(await press('ArrowRight')).toBe(TODAY);
    expect(await press('Home')).toBe('2027-01-01');
    expect(await press('ArrowRight')).toBe('2027-01-01');
    expect(await press('End')).toBe('2027-12-31');
    expect(document.querySelectorAll('[data-day][tabindex="0"]')).toHaveLength(1);
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('status')).toHaveTextContent('2027-12-31');
    await userEvent.keyboard('{ArrowUp} ');
    expect(screen.getByRole('status')).toHaveTextContent('2027-12-30');
  });

  it('turns the arrows around in English', async () => {
    setLocale('en');
    renderScreen(<Grid />);
    (await cell(/14 September/)).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(dateOf(document.activeElement)).toBe('2027-09-21');
  });

  it('shows the words of a day while it is pointed at or focused', async () => {
    renderScreen(<Grid />);
    const line = await screen.findByTestId('day-line');
    await userEvent.hover(await cell(/ 5 مايو/));
    expect(line).toHaveTextContent('الأربعاء 5 مايو، مفيش خطة ولا شغل');
    await userEvent.unhover(await cell(/ 5 مايو/));
    await userEvent.tab();
    expect(line).toHaveTextContent('الثلاثاء 14 سبتمبر');
  });

  it('is one month on a phone, opened on this one, with the year to choose another from', async () => {
    onPhone();
    renderScreen(<Grid />);
    expect(await screen.findByRole('grid', { name: 'أيام سبتمبر 2027' })).toBeInTheDocument();
    expect(screen.getAllByRole('gridcell')).toHaveLength(30);
    await userEvent.click(within(screen.getByRole('group', { name: 'اختار شهر' })).getByRole('button', { name: 'فبراير' }));
    expect(screen.getAllByRole('gridcell')).toHaveLength(28);
    await userEvent.click(screen.getByRole('button', { name: 'الشهر اللي قبله' }));
    expect(screen.getByRole('grid', { name: 'أيام يناير 2027' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'الشهر اللي قبله' })).toBeDisabled();
  });

  it('moves over the edge of a month on a phone, a day sideways and a week down', async () => {
    onPhone();
    renderScreen(<Grid start="2027-09-28" />);
    (await cell(/ 28 سبتمبر/)).focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(dateOf(document.activeElement)).toBe('2027-09-29');
    await userEvent.keyboard('{ArrowDown}');
    expect(dateOf(document.activeElement)).toBe('2027-10-06');
    expect(screen.getByRole('grid', { name: 'أيام أكتوبر 2027' })).toBeInTheDocument();
    await userEvent.keyboard('{End}');
    expect(dateOf(document.activeElement)).toBe('2027-10-31');
  });
});

const open = (path = '/year/2027') => renderScreen(<YearPage />, { path, route: '/year/:year?' });
const theYear = ({ params }: RequestOf<'year'>) => aYear(Number(params.year));
const theDay = ({ params }: RequestOf<'day'>) => aDay(params.date);

describe('the year page', () => {
  it('opens this year, and goes to others', async () => {
    const server = fakeApi({ year: theYear, listProjects: [] });
    const { router } = open('/year');
    expect(await screen.findByRole('heading', { name: 'سنة 2027' })).toBeInTheDocument();
    await cell(/ 14 سبتمبر/);
    await userEvent.click(screen.getByRole('button', { name: /اللي بعدها/ }));
    expect(await screen.findByRole('grid', { name: 'أيام سنة 2028' })).toBeInTheDocument();
    expect(screen.getAllByRole('gridcell')).toHaveLength(366);
    expect(router.state.location.pathname).toBe('/year/2028');
    expect(server.calls('year').map(({ params }) => params.year)).toEqual(['2027', '2028']);
  });

  it('tells the totals in one sentence, and the current streak only for this year', async () => {
    const totals = { trackedSeconds: 432_000, doneCount: 45, activeDays: 60, missedDays: 5, longestStreak: 12, currentStreak: 3 };
    const server = fakeApi({ year: aYear(2027, {}, totals), listProjects: [] });
    open();
    expect(await screen.findByText(
      'اشتغلت 120 س، خلصت 45 مهمة، أطول سلسلة 12 يوم ورا بعض، السلسلة الحالية 3 أيام، 5 أيام كان فيها خطة وماتعملش منها حاجة.',
    )).toBeInTheDocument();
    server.answers.year = aYear(2026, {}, totals);
    await userEvent.click(screen.getByRole('button', { name: /اللي قبلها/ }));
    await waitFor(() => expect(screen.queryByText(/السلسلة الحالية/)).not.toBeInTheDocument());
    expect(screen.getByText(/أطول سلسلة 12 يوم/)).toBeInTheDocument();
  });

  it('says how an empty year fills up', async () => {
    fakeApi({ year: theYear, listProjects: [] });
    open();
    expect(await screen.findByText(/أول ما تشتغل على مهمة أو تخلصها/)).toBeInTheDocument();
  });

  it('keeps the filter in the address, and asks the server for it', async () => {
    const server = fakeApi({ year: theYear, listProjects: projects, day: theDay });
    const { router } = open('/year/2027?day=2027-05-05');
    const filter = await screen.findByRole('group', { name: 'اعرض' });
    await within(filter).findByRole('option', { name: 'كورس React' });
    expect(within(filter).getByRole('button', { name: 'الكل' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(within(filter).getByRole('button', { name: 'الكورسات' }));
    expect(router.state.location.search).toBe('?kind=course&day=2027-05-05');
    await userEvent.selectOptions(within(filter).getByRole('combobox'), 'موقع الشغل');
    expect(router.state.location.search).toBe(`?projectId=${site.id}&day=2027-05-05`);
    expect(within(filter).getByRole('button', { name: 'الكورسات' })).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() => expect(server.calls('year').map(({ query }) => query)).toEqual([{}, { kind: 'course' }, { projectId: site.id }]));
  });

  it('opens with the filter of its address, and leaves out what makes no sense in it', async () => {
    const server = fakeApi({ year: theYear, listProjects: projects });
    const { unmount } = open(`/year/2027?projectId=${course.id}`);
    await waitFor(() => expect(screen.getByRole('combobox')).toHaveDisplayValue('كورس React'));
    unmount();
    open('/year/abc?kind=x&day=2026-01-01');
    await cell(/ 14 سبتمبر/);
    expect(server.calls('year').map(({ params, query }) => [params.year, query])).toEqual([['2027', { projectId: course.id }], ['2027', {}]]);
    expect(server.calls('day')).toHaveLength(0);
  });

  it('says when the year did not load, and tries again', async () => {
    const server = fakeApi({ year: refuse('VALIDATION'), listProjects: [] });
    open();
    const alert = await screen.findByRole('alert');
    server.answers.year = aYear();
    await userEvent.click(within(alert).getByRole('button', { name: 'جرّب تاني' }));
    expect(await cell(/ 14 سبتمبر/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('the details of a day', () => {
  const past = '2027-09-07';
  const at = (time: string) => `${past}T${time}:00Z`;
  const full = aDay(past, {
    state: 'active', trackedSeconds: 7800, doneCount: 1, plannedCount: 2,
    groups: [
      {
        project: { ...course, totalTasks: 12, doneTasks: 4 }, trackedSeconds: 6000,
        tasks: [
          { id: anId(1), title: 'الدرس 4', url: 'https://example.com/4', status: 'done', doneThatDay: true, trackedSeconds: 4800, sessions: [{ startedAt: at('06:05'), endedAt: at('07:25') }] },
          { id: anId(2), title: 'الدرس 5', url: null, status: 'started', doneThatDay: false, trackedSeconds: 1200, sessions: [{ startedAt: at('08:00'), endedAt: at('08:20') }] },
        ],
      },
      {
        project: { ...site, totalTasks: 3, doneTasks: 1 }, trackedSeconds: 1800,
        tasks: [{ id: anId(3), title: 'الصفحة الأولى', url: null, status: 'done', doneThatDay: false, trackedSeconds: 1800, sessions: [{ startedAt: at('10:00'), endedAt: at('10:30') }] }],
      },
    ],
    untouched: [aTask({ id: anId(4), title: 'اتصل بالبنك', plannedDate: past })],
  });
  const loaded = (day: Day = full) => fakeApi({ year: theYear, listProjects: projects, day });
  const details = () => screen.findByRole('region', { name: 'الثلاثاء 7 سبتمبر' });
  const row = async (name: string) => {
    const found = (await screen.findByRole('link', { name })).closest('li');
    if (!found) throw new Error(`${name} is not in a list`);
    return within(found);
  };

  it('open from the cell with links to everything that was done', async () => {
    loaded();
    const { router } = open();
    await userEvent.click(await cell(/ 7 سبتمبر/));
    expect(router.state.location.search).toBe(`?day=${past}`);
    expect(await cell(/ 7 سبتمبر/)).toHaveAttribute('aria-selected', 'true');
    const day = within(await details());
    expect(screen.getByRole('heading', { name: 'الثلاثاء 7 سبتمبر' })).toHaveFocus();
    expect(await day.findByText('اشتغلت 2 س 10 د، خلصت مهمة')).toBeInTheDocument();

    const lessons = within(day.getByRole('region', { name: 'كورس React' }));
    expect(lessons.getByRole('link', { name: 'كورس React' })).toHaveAttribute('href', `/projects/${course.id}`);
    expect(lessons.getByText('خلص 4 من 12')).toBeInTheDocument();
    expect(lessons.getByText('1 س 40 د')).toBeInTheDocument();
    expect(lessons.getByRole('link', { name: 'الدرس 4' })).toHaveAttribute('href', `/tasks/${anId(1)}`);
    for (const [name, url] of [['كورس React', 'https://example.com/react'], ['الدرس 4', 'https://example.com/4']]) {
      const link = await lessons.findByRole('link', { name: `افتح لينك «${name}» في تاب جديد` });
      expect(link).toHaveAttribute('href', url);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link.getAttribute('rel')).toContain('noopener');
    }
  });

  it('tell finished from unfinished in words, with the times in the time zone of the account', async () => {
    loaded();
    open(`/year/2027?day=${past}`);
    const finished = await row('الدرس 4');
    expect(finished.getByText('خلصت')).toBeInTheDocument();
    // Cairo is three hours ahead in September.
    expect(finished.getByText(/^من .*9:05 ص.* لحد .*10:25 ص/)).toBeInTheDocument();
    expect((await row('الدرس 5')).getByText('ما خلصتش')).toBeInTheDocument();
    expect((await row('الصفحة الأولى')).getByText('خلصت في يوم تاني')).toBeInTheDocument();
  });

  it('show a session that is still running', async () => {
    const started = `${TODAY}T08:00:00Z`;
    loaded(aDay(TODAY, {
      state: 'active', trackedSeconds: 3600,
      groups: [{
        project: { ...site, totalTasks: 1, doneTasks: 0 }, trackedSeconds: 3600,
        tasks: [{ id: anId(1), title: 'مذاكرة', url: null, status: 'running', doneThatDay: false, trackedSeconds: 3600, sessions: [{ startedAt: started, endedAt: null }] }],
      }],
    }));
    open(`/year/2027?day=${TODAY}`);
    const running = await row('مذاكرة');
    expect(running.getByText('شغّالة دلوقتي')).toBeInTheDocument();
    expect(running.getByText(/11:00 ص.* ولسه شغّالة/)).toBeInTheDocument();
  });

  it('list what was planned and not done, with where each task is now', async () => {
    const untouched: Task[] = [
      aTask({ id: anId(1), title: 'لسه', plannedDate: past }),
      aTask({ id: anId(2), title: 'من غير', plannedDate: null, postponedCount: 1 }),
      aTask({ id: anId(3), title: 'اتأجلت', plannedDate: '2027-09-15', postponedCount: 1 }),
      aTask({ id: anId(4), title: 'خلصت بعدها', plannedDate: '2027-09-10', status: 'done', completedAt: '2027-09-10T22:30:00Z' }),
      aTask({ id: anId(5), title: 'محطوطة', plannedDate: TODAY }),
    ];
    loaded(aDay(past, { state: 'missed', plannedCount: 5, untouched }));
    open(`/year/2027?day=${past}`);
    expect(await screen.findByRole('heading', { name: 'كان في الخطة وماتعملش' })).toBeInTheDocument();
    expect((await row('لسه')).getByText('لسه على اليوم ده')).toBeInTheDocument();
    expect((await row('من غير')).getByText('بقت من غير يوم')).toBeInTheDocument();
    expect((await row('اتأجلت')).getByText('بقت بكرة')).toBeInTheDocument();
    // Half past one in the night of the 11th in Cairo.
    expect((await row('خلصت بعدها')).getByText('خلصت السبت 11 سبتمبر')).toBeInTheDocument();
    expect((await row('محطوطة')).getByText('بقت النهارده')).toBeInTheDocument();
    const movable = screen.getAllByRole('button', { name: /^انقل «/ }).map((button) => button.getAttribute('aria-label'));
    expect(movable).toEqual(['انقل «لسه» للنهارده', 'انقل «من غير» للنهارده', 'انقل «اتأجلت» للنهارده']);
  });

  it('move a task to today in one press, without losing the focus', async () => {
    const server = loaded();
    const moved = aTask({ id: anId(4), title: 'اتصل بالبنك', plannedDate: TODAY });
    server.answers.moveTasks = () => {
      server.answers.day = { ...full, untouched: [moved] };
      return [moved];
    };
    open(`/year/2027?day=${past}`);
    await userEvent.click(await screen.findByRole('button', { name: 'انقل «اتصل بالبنك» للنهارده' }));
    expect(server.calls('moveTasks')[0]?.body).toEqual({ taskIds: [anId(4)], toDate: TODAY });
    expect(await (await row('اتصل بالبنك')).findByText('بقت النهارده')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^انقل «/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'اتصل بالبنك' })).toHaveFocus();
    expect(await screen.findByRole('button', { name: 'تراجع' })).toBeInTheDocument();
  });

  it('do not call the plan of a coming day missed', async () => {
    loaded(aDay('2027-09-20', { state: 'future', plannedCount: 1, untouched: [aTask({ plannedDate: '2027-09-20' })] }));
    open('/year/2027?day=2027-09-20');
    expect(await screen.findByRole('heading', { name: 'في الخطة ولسه ما بدأش' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^انقل «/ })).not.toBeInTheDocument();
  });

  it('follow the filter of the grid, and can show the rest of the day', async () => {
    loaded();
    const { router } = open(`/year/2027?kind=project&day=${past}`);
    const day = within(await details());
    // Of the whole day, which was two hours. The task says it as well.
    expect(await day.findAllByText('اشتغلت 30 د')).toHaveLength(2);
    expect(day.queryByText(/2 س 10 د/)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'كورس React' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'اعرض اليوم كله' }));
    expect(await screen.findByRole('region', { name: 'كورس React' })).toBeInTheDocument();
    expect(router.state.location.search).toBe(`?day=${past}`);
  });

  it('step from day to day, over the end of the year', async () => {
    const server = fakeApi({ year: theYear, listProjects: [], day: theDay });
    const { router } = open('/year/2027?kind=course&day=2027-01-01');
    await userEvent.click(await screen.findByRole('button', { name: 'اليوم اللي قبله' }));
    expect(await screen.findByRole('region', { name: 'الخميس 31 ديسمبر' })).toBeInTheDocument();
    expect(router.state.location).toMatchObject({ pathname: '/year/2026', search: '?kind=course&day=2026-12-31' });
    await waitFor(() => expect(server.calls('day').map(({ params }) => params.date)).toEqual(['2027-01-01', '2026-12-31']));
    expect(await cell(/31 ديسمبر/)).toHaveAttribute('aria-selected', 'true');
  });

  it('give the focus back to the last shown day when they close', async () => {
    fakeApi({ year: theYear, listProjects: [], day: theDay });
    const { router } = open();
    (await cell(/ 7 سبتمبر/)).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('button', { name: 'اليوم اللي بعده' }));
    await userEvent.click(screen.getByRole('button', { name: 'اقفل' }));
    expect(router.state.location.search).toBe('');
    expect(await cell(/ 8 سبتمبر/)).toHaveFocus();
  });

  it('are a sheet on a phone, which gives the focus back too', async () => {
    onPhone();
    fakeApi({ year: theYear, listProjects: [], day: theDay });
    open();
    await userEvent.click(await cell(/ 7 سبتمبر/));
    expect(await screen.findByRole('dialog', { name: 'الثلاثاء 7 سبتمبر' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'اليوم اللي بعده' }));
    expect(await screen.findByRole('dialog', { name: 'الأربعاء 8 سبتمبر' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-day', '2027-09-08'));
  });

  it('say what to do about an empty day', async () => {
    fakeApi({ year: theYear, listProjects: [], day: theDay });
    const { unmount } = open(`/year/2027?day=${past}`);
    expect(await screen.findByText(/لو اشتغلت ونسيت تسجّل/)).toBeInTheDocument();
    unmount();
    const later = addDays(TODAY, 3);
    open(`/year/2027?day=${later}`);
    expect(await screen.findByRole('link', { name: 'افتح الأسبوع ده' })).toHaveAttribute('href', `/week/${later}`);
  });

  it('say when the day did not load, and try again', async () => {
    const server = fakeApi({ year: theYear, listProjects: projects, day: refuse('OFFLINE') });
    open(`/year/2027?day=${past}`);
    const alert = await screen.findByRole('alert');
    server.answers.day = full;
    await userEvent.click(within(alert).getByRole('button', { name: 'جرّب تاني' }));
    expect(await screen.findByRole('region', { name: 'كورس React' })).toBeInTheDocument();
  });
});
