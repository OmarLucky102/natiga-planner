import type { Task, TaskDetail, Today } from '@life/contract';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aTask, anId, fakeApi, refuse, renderScreen } from '@/app/testing';
import TodayPage from './TodayPage';

const NOW = '2027-01-05T10:00:00Z';
const TODAY = '2027-01-05';
beforeEach(() => { vi.useFakeTimers({ now: new Date(NOW), toFake: ['Date'] }); });

const aToday = (parts: Partial<Today> = {}): Today => ({
  date: TODAY,
  summary: { date: TODAY, state: 'open', trackedSeconds: 0, doneCount: 0, plannedCount: 0 },
  running: null,
  tasks: [],
  overdue: [],
  attention: [], suggestions: [],
  ...parts,
});
const course = { id: anId(901), name: 'كورس SQL', kind: 'course', isInbox: false, color: 'violet' } as const;
const running = (parts: Partial<Task> = {}) =>
  aTask({ id: anId(7), title: 'اكتب التقرير', plannedDate: TODAY, status: 'running', runningSince: '2027-01-05T09:00:00Z', ...parts });
const detail = (task: Task, startedAt: string): TaskDetail => ({
  ...task, note: null, createdAt: '2027-01-01T08:00:00Z', postponements: [],
  entries: [{ id: anId(70), taskId: task.id, startedAt, endedAt: null }],
});
const titles = (list: HTMLElement) => within(list).getAllByRole('checkbox').map((box) => box.getAttribute('aria-label'));
const press = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }));

describe('the leaf', () => {
  it('shows the day in the time zone of the account', async () => {
    vi.setSystemTime('2027-12-23T22:30:00Z');
    fakeApi({ today: aToday({ date: '2027-12-24', tasks: [aTask()] }) });
    renderScreen(<TodayPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('24 ديسمبر');
    expect(screen.getByText('اليوم 358 من 365')).toBeInTheDocument();
    await screen.findByRole('list', { name: 'مهام النهارده' });
  });
});

describe('the lists', () => {
  it('put finished tasks last, and the running task only in its panel', async () => {
    const run = running();
    const done = aTask({ id: anId(2), title: 'خلصانة', status: 'done', completedAt: NOW, trackedSeconds: 1200 });
    fakeApi({ today: aToday({ running: run, tasks: [done, run, aTask({ plannedDate: TODAY })] }) });
    renderScreen(<TodayPage />);
    const list = await screen.findByRole('list', { name: 'مهام النهارده' });
    expect(titles(list)).toEqual(['خلصت «ادفع فاتورة النت»', 'خلصت «خلصانة»']);
    expect(screen.getAllByText('اكتب التقرير')).toHaveLength(1);
    expect(within(list).getByText('اشتغلت 20 د')).toBeInTheDocument();
    expect(screen.getByText('خلصت 1 من 3')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'شغّالة دلوقتي' })).getByRole('timer')).toHaveTextContent('1:00:00');
  });

  it('can be put in order with the keyboard, and stay so while the server answers', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const rows = [...document.querySelectorAll('ul[aria-label="مهام النهارده"] > li')];
      return new DOMRect(0, rows.findIndex((row) => row.contains(this)) * 50, 300, 50);
    });
    const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    const run = running();
    const [a, b] = [aTask({ id: anId(1), title: 'أ', plannedDate: TODAY }), aTask({ id: anId(2), title: 'ب', plannedDate: TODAY })];
    const server = fakeApi({
      today: aToday({ running: run, tasks: [run, a, b] }),
      orderTasks: () => { server.answers.today = aToday({ running: run, tasks: [run, b, a] }); },
    });
    renderScreen(<TodayPage />);
    (await screen.findByRole('button', { name: 'رتّب «أ» بالأسهم' })).focus();
    for (const key of [' ', '{ArrowDown}', ' ']) { await userEvent.keyboard(key); await settle(); }
    expect(titles(screen.getByRole('list', { name: 'مهام النهارده' }))[0]).toBe('خلصت «ب»');
    expect(server.calls('orderTasks').map((call) => call.body)).toEqual([{ taskIds: [run.id, b.id, a.id] }]);
  });

  it('move a started task into the panel and take the keyboard there', async () => {
    const task = aTask({ plannedDate: TODAY });
    const started = { ...task, status: 'running', runningSince: NOW } as const;
    const server = fakeApi({
      today: aToday({ tasks: [task] }),
      startTask: () => { server.answers.today = aToday({ running: started, tasks: [started] }); return started; },
    });
    renderScreen(<TodayPage />);
    await press('ابدأ «ادفع فاتورة النت»');
    const panel = await screen.findByRole('region', { name: 'شغّالة دلوقتي' });
    expect(within(panel).getByRole('link', { name: 'ادفع فاتورة النت' })).toHaveFocus();
    await waitFor(() => expect(server.calls('today')).toHaveLength(2));
  });

  it('move every late task to today at once', async () => {
    const late = [1, 2].map((n) => aTask({ id: anId(n), title: `مهمة ${n}`, plannedDate: '2027-01-03' }));
    const server = fakeApi({
      today: aToday({ overdue: late, tasks: [aTask({ id: anId(3), title: 'تالتة', plannedDate: TODAY })] }),
      moveTasks: () => { server.answers.today = aToday({ tasks: late }); return late; },
    });
    renderScreen(<TodayPage />);
    await press('انقل الكل للنهارده');
    await waitFor(() => expect(screen.queryByRole('list', { name: 'متأخرة' })).not.toBeInTheDocument());
    expect(server.calls('moveTasks')[0]?.body).toEqual({ taskIds: [anId(1), anId(2)], toDate: TODAY });
  });
});

describe('with nothing planned', () => {
  const inbox = {
    ...aTask().project, area: { id: anId(800), name: 'شخصي', color: 'slate' }, status: 'active', note: null, url: null, startDate: null,
    dueDate: null, completedAt: null, createdAt: NOW, totalTasks: 0, doneTasks: 0, trackedSeconds: 0, lastActivityDate: null,
  } as const;

  it('helps a new account to begin, and later leads to the week', async () => {
    const server = fakeApi({ today: aToday(), listProjects: [{ ...inbox, labels: [] }] });
    const first = renderScreen(<TodayPage />);
    expect(await screen.findByRole('link', { name: 'ضيف مشروع أو كورس' })).toHaveAttribute('href', '/projects');
    first.unmount();
    server.answers.listProjects = [{ ...inbox, labels: [], totalTasks: 3, doneTasks: 3 }];
    renderScreen(<TodayPage />);
    expect(await screen.findByRole('link', { name: 'رتّب الأسبوع' })).toHaveAttribute('href', '/week');
  });
});

describe('needs attention', () => {
  it('stops a forgotten session at the time given, over midnight', async () => {
    const task = running({ runningSince: '2027-01-04T20:00:00Z' });
    const server = fakeApi({
      today: aToday({ running: task, tasks: [task], attention: [{ type: 'longRunning', task }] }),
      getTask: detail(task, '2027-01-04T20:00:00Z'),
      updateEntry: { id: anId(70), taskId: task.id, startedAt: '2027-01-04T20:00:00Z', endedAt: '2027-01-04T23:30:00Z' },
    });
    renderScreen(<TodayPage />);
    await press('حدد وقفت إمتى');
    const dialog = await screen.findByRole('dialog', { name: 'اشتغلت لحد إمتى؟' });
    await userEvent.type(await within(dialog).findByLabelText('لحد الساعة'), '01:30');
    expect(within(dialog).getByText('المدة 3 س 30 د، وبتخلص النهارده')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'احفظ' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.calls('updateEntry')[0]).toMatchObject({
      params: { id: anId(70) }, body: { startedAt: '2027-01-04T20:00:00.000Z', endedAt: '2027-01-04T23:30:00.000Z' },
    });
  });

  it('says so when the task has stopped on another device meanwhile', async () => {
    const task = running({ runningSince: '2027-01-05T04:00:00Z' });
    fakeApi({
      today: aToday({ running: task, tasks: [task], attention: [{ type: 'longRunning', task }] }),
      getTask: { ...detail(task, NOW), entries: [] },
    });
    renderScreen(<TodayPage />);
    await press('حدد وقفت إمتى');
    expect(await screen.findByText('المهمة دي وقفت خلاص.')).toBeInTheDocument();
  });

  it('says when a project is due, and marks a late one', async () => {
    const days = ['2027-01-02', '2027-01-04', TODAY, '2027-01-06', '2027-01-07', '2027-01-12'];
    fakeApi({
      today: aToday({ attention: days.map((dueDate, n) => ({ type: 'due', project: { ...course, id: anId(910 + n) }, dueDate, openTasks: 1 })) }),
      listProjects: [],
    });
    renderScreen(<TodayPage />);
    const items = within(await screen.findByRole('list', { name: 'محتاجة منك نظرة' })).getAllByRole('listitem');
    expect(items.map((item) => item.querySelector('p')?.textContent)).toEqual([
      'كورس SQL كان لازم يخلص من 3 أيام.', 'كورس SQL كان لازم يخلص امبارح.', 'كورس SQL لازم يخلص النهارده.',
      'كورس SQL لازم يخلص بكرة.', 'كورس SQL لازم يخلص بعد يومين.', 'كورس SQL لازم يخلص بعد 7 أيام.',
    ]);
    expect(items.map((item) => item.querySelector('.text-red') !== null)).toEqual([true, true, false, false, false, false]);
  });

  it('plans the next task of a due project, or leads to it when it has none', async () => {
    const task = aTask({ project: course });
    const empty = { ...course, id: anId(902), kind: 'project' as const };
    const server = fakeApi({
      today: aToday({ attention: [{ type: 'due', project: course, dueDate: TODAY, openTasks: 1 }, { type: 'due', project: empty, dueDate: TODAY, openTasks: 0 }] }),
      listProjects: [],
      listTasks: [task],
      moveTasks: [task],
    });
    renderScreen(<TodayPage />);
    expect(await screen.findByRole('link', { name: 'افتح المشروع' })).toHaveAttribute('href', `/projects/${empty.id}`);
    // One button only: the empty project has nothing to plan.
    await press('حط الدرس الجاي النهارده');
    await waitFor(() => expect(server.calls('moveTasks')[0]?.body).toEqual({ taskIds: [task.id], toDate: TODAY }));
    expect(screen.queryByRole('button', { name: 'حط أول مهمة النهارده' })).not.toBeInTheDocument();
  });

  it('plans the first lesson that is not already planned for today', async () => {
    const lessons = [1, 2].map((n) => aTask({ id: anId(n), title: `الدرس ${n}`, project: course, plannedDate: n === 1 ? TODAY : null }));
    const server = fakeApi({
      today: aToday({ tasks: lessons.slice(0, 1), attention: [{ type: 'idle', project: course, days: 12 }] }),
      listTasks: lessons,
      moveTasks: lessons,
    });
    renderScreen(<TodayPage />);
    const item = within(await screen.findByRole('list', { name: 'محتاجة منك نظرة' })).getByRole('listitem');
    expect(item).toHaveTextContent('كورس SQL واقف من 12 يوم.');
    expect(within(item).getByRole('link', { name: 'كورس SQL' })).toHaveAttribute('href', `/projects/${course.id}`);
    await press('حط الدرس الجاي النهارده');
    await waitFor(() => expect(server.calls('moveTasks')[0]?.body).toEqual({ taskIds: [anId(2)], toDate: TODAY }));
    expect(server.calls('listTasks')[0]?.query).toEqual({ projectId: course.id, state: 'open' });
    await screen.findByRole('button', { name: 'تراجع' });
  });

  it('links to a postponed task and to last week, and offers to act on each', async () => {
    const task = aTask({ plannedDate: TODAY, postponedCount: 4 });
    fakeApi({
      today: aToday({
        tasks: [aTask({ id: anId(5), title: 'غيرها' })],
        attention: [{ type: 'postponed', task, count: 4 }, { type: 'weekBehind', weekStart: '2026-12-26', planned: 11, done: 3 }],
      }),
    });
    renderScreen(<TodayPage />);
    const [postponed, week] = within(await screen.findByRole('list', { name: 'محتاجة منك نظرة' })).getAllByRole('listitem');
    if (!postponed || !week) throw new Error('two items expected');
    expect(postponed).toHaveTextContent('ادفع فاتورة النت اتأجلت 4 مرات.');
    expect(within(postponed).getByRole('link')).toHaveAttribute('href', `/tasks/${task.id}`);
    expect(within(postponed).getByRole('button', { name: 'ابدأ «ادفع فاتورة النت»' })).toBeInTheDocument();
    expect(week).toHaveTextContent('خلصت 3 من 11 مهمة');
    expect(within(week).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/week/2026-12-26', '/week']);
  });
});

describe('the day', () => {
  const beforeMidnight = '2027-01-05T21:59:30Z';
  const yesterday = aToday({ tasks: [aTask({ title: 'مهمة امبارح', plannedDate: TODAY })] });
  const next = aToday({ date: '2027-01-06', tasks: [aTask({ id: anId(2), title: 'مهمة الأربع', plannedDate: '2027-01-06' })] });

  it('turns by itself at midnight in the time zone of the account', async () => {
    vi.useFakeTimers({ now: new Date(beforeMidnight), toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const server = fakeApi({ today: yesterday });
    renderScreen(<TodayPage />);
    await screen.findByText('مهمة امبارح');
    server.answers.today = next;
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(server.calls('today')).toHaveLength(1);
    await act(() => vi.advanceTimersByTimeAsync(11_000));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('6 يناير');
    expect(await screen.findByText('مهمة الأربع')).toBeInTheDocument();
    expect(screen.queryByText('مهمة امبارح')).not.toBeInTheDocument();
  });

  it('turns when the phone wakes up, keeping what runs and not calling yesterday’s tasks today’s', async () => {
    vi.setSystemTime(beforeMidnight);
    const run = running({ runningSince: '2027-01-05T21:00:00Z' });
    const server = fakeApi({ today: { ...yesterday, running: run, tasks: [...yesterday.tasks, run] } });
    renderScreen(<TodayPage />);
    await screen.findByText('مهمة امبارح');
    server.answers.today = refuse('OFFLINE');
    vi.setSystemTime('2027-01-06T05:00:00Z');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(await screen.findByRole('alert')).toHaveTextContent('مش عارفين نوصل للسيرفر');
    expect(screen.queryByText('مهمة امبارح')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'اكتب التقرير' })).toBeInTheDocument();
    server.answers.today = next;
    await press('جرّب تاني');
    expect(await screen.findByText('مهمة الأربع')).toBeInTheDocument();
  });
});

describe('what Money says', () => {
  it('asks for the salary and names the limit, each leading to Money', async () => {
    fakeApi({
      today: aToday({ tasks: [aTask()], attention: [{ type: 'salary' }, { type: 'limit', name: 'أكل', spent: 180_000, monthlyLimit: 200_000 }] }),
    });
    renderScreen(<TodayPage />);
    const [salary, limit] = within(await screen.findByRole('list', { name: 'محتاجة منك نظرة' })).getAllByRole('listitem');
    if (!salary || !limit) throw new Error('Two lines were expected');
    expect(salary).toHaveTextContent('المرتب نزل؟ لسه ما سجّلتوش.');
    expect(within(salary).getByRole('link', { name: 'سجّل المرتب' })).toHaveAttribute('href', '/money');
    expect(limit).toHaveTextContent('قرّبت من حد «أكل»: صرفت 1,800 جنيه من 2,000 جنيه.');
  });

  it('says when a limit was passed', async () => {
    fakeApi({ today: aToday({ tasks: [aTask()], attention: [{ type: 'limit', name: 'أكل', spent: 210_000, monthlyLimit: 200_000 }] }) });
    renderScreen(<TodayPage />);
    expect(await screen.findByText(/عدّيت حد/)).toBeInTheDocument();
  });
});

describe('the suggestions', () => {
  const lesson = aTask({ id: anId(5), title: 'الدرس 4', project: course, plannedMinutes: 45 });
  const begun = aTask({ id: anId(6), title: 'المقدمة', status: 'started', trackedSeconds: 1200 });
  const suggestions: Today['suggestions'] = [{ task: begun, reason: 'started' }, { task: lesson, reason: 'next' }];

  it('say why, and plan the task for today with one press', async () => {
    const server = fakeApi({
      today: aToday({ tasks: [aTask()], suggestions }),
      moveTasks: () => {
        const moved = { ...lesson, plannedDate: TODAY };
        server.answers.today = aToday({ tasks: [aTask(), moved], suggestions: suggestions.slice(0, 1) });
        return [moved];
      },
    });
    renderScreen(<TodayPage />);
    const list = await screen.findByRole('list', { name: 'ممكن تعملها النهارده' });
    const [first, second] = within(list).getAllByRole('listitem');
    expect(first).toHaveTextContent('اشتغلت فيها 20 د ولسه ما خلصتش');
    expect(second).toHaveTextContent('الدرس الجاي في الكورس');
    await press('حط «الدرس 4» النهارده');
    expect(server.calls('moveTasks').map(({ body }) => body)).toEqual([{ taskIds: [lesson.id], toDate: TODAY }]);
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'مهام النهارده' })).getByText('الدرس 4')).toBeInTheDocument());
    expect(within(list).queryByText('الدرس 4')).not.toBeInTheDocument();
  });

  it('come back when the server refuses', async () => {
    fakeApi({ today: aToday({ tasks: [aTask()], suggestions }), moveTasks: refuse('INTERNAL') });
    renderScreen(<TodayPage />);
    await press('حط «الدرس 4» النهارده');
    expect(await screen.findByRole('button', { name: 'حط «الدرس 4» النهارده' })).toBeInTheDocument();
  });
});
