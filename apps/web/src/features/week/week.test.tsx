import { addDays, dateRange, type Project, type Task, type TaskDetail, type Week } from '@life/contract';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aTask, aUser, anId, fakeApi, refuse, renderScreen } from '@/app/testing';
import { setLocale } from '@/i18n';
import WeekPage from './WeekPage';

/** Tuesday. The week of an account that starts on Saturday is 2 to 8 January. */
const NOW = new Date('2027-01-05T10:00:00Z');
beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); });

const START = '2027-01-02';

function aWeek(tasks: Record<string, Task[]> = {}, start = START): Week {
  const days = dateRange(start, addDays(start, 6)).map((date) => ({
    date,
    state: date < '2027-01-05' ? 'rest' as const : 'future' as const,
    trackedSeconds: 0,
    doneCount: 0,
    plannedCount: tasks[date]?.length ?? 0,
    tasks: tasks[date] ?? [],
    expected: [],
  }));
  const planned = days.reduce((sum, day) => sum + day.plannedCount, 0);
  return { start, end: addDays(start, 6), today: '2027-01-05', days, totals: { trackedSeconds: 0, planned, done: 0 } };
}

const aProject = (parts: Partial<Project> = {}): Project => ({
  id: anId(900), name: 'متفرقات', kind: 'project', isInbox: true, color: 'slate',
  area: { id: anId(800), name: 'شخصي', color: 'slate' },
  status: 'active', note: null, url: null, startDate: null, dueDate: null, completedAt: null,
  createdAt: '2027-01-01T00:00:00Z', totalTasks: 0, doneTasks: 0, trackedSeconds: 0, lastActivityDate: null, labels: [],
  ...parts,
});
const course = aProject({ id: anId(901), name: 'كورس SQL', kind: 'course', isInbox: false, color: 'violet' });
const inCourse = { id: course.id, name: course.name, kind: course.kind, isInbox: false, color: course.color };

const detail = (task: Task, postponements: TaskDetail['postponements']): TaskDetail =>
  ({ ...task, note: null, createdAt: '2027-01-01T00:00:00Z', entries: [], postponements });

const open = (path = '/week', user = aUser()) => renderScreen(<WeekPage />, { path, route: '/week/:date?', user });
const day = (name: string | RegExp) => screen.findByRole('region', { name });
const WED = /^الأربعاء/;
const THU = /^الخميس/;

function later<T>() {
  let answer: (value: T) => void = () => {};
  const promise = new Promise<T>((resolve) => { answer = resolve; });
  return { promise, answer };
}

/** jsdom has no layout: put the days beside each other from right to left, 100 wide, and rows at the top of their day. */
function layOut() {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const days = [...document.querySelectorAll('[role="group"] > section')];
    const at = days.findIndex((section) => section.contains(this));
    const isDay = days.includes(this);
    // What follows the pointer is placed by its style, over the row it was picked up from.
    const lifted = this.closest<HTMLElement>('[style*="position: fixed"][style*="width"]');
    if (lifted) return new DOMRect(parseFloat(lifted.style.left), parseFloat(lifted.style.top), parseFloat(lifted.style.width), 40);
    return at === -1 ? new DOMRect(-400, 0, 200, 40) : new DOMRect((6 - at) * 100, isDay ? 0 : 60, 100, isDay ? 400 : 40);
  });
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

async function pickUp(title: string) {
  const handle = await screen.findByRole('button', { name: `انقل «${title}» بالأسهم` });
  handle.focus();
  await userEvent.keyboard(' ');
  await settle();
}
async function press(...keys: string[]) {
  for (const key of keys) {
    await userEvent.keyboard(key);
    await settle();
  }
}

describe('the week', () => {
  it('begins on the day the account starts its week, with each task on its day', async () => {
    const server = fakeApi({ week: aWeek({ '2027-01-06': [aTask({ plannedDate: '2027-01-06' })] }), listProjects: [aProject()], listTasks: [] });
    open();
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('من 2 لـ 8 يناير');
    const names = screen.getAllByRole('region').map((region) => region.querySelector('h2')?.textContent ?? '').slice(0, 7);
    expect(names[0]).toMatch(/^السبت2 يناير$/);
    expect(names[6]).toMatch(/^الجمعة8 يناير$/);
    expect(await within(await day(WED)).findByRole('link', { name: 'ادفع فاتورة النت' })).toBeInTheDocument();
    expect(await day(/^الثلاثاء/)).toHaveAttribute('aria-current', 'date');
    expect(server.calls('week')[0]?.params).toEqual({ date: START });
  });

  it('keeps the shown week in the address, and never shows tasks of another week while one loads', async () => {
    const next = later<Week>();
    fakeApi({
      week: ({ params }) => (params.date === START ? aWeek({ '2027-01-06': [aTask({ plannedDate: '2027-01-06' })] }) : next.promise),
      listProjects: [aProject()],
      listTasks: [],
    });
    const { router } = open();
    await screen.findByRole('link', { name: 'ادفع فاتورة النت' });
    await userEvent.click(screen.getByRole('link', { name: 'الأسبوع اللي بعده' }));
    expect(router.state.location.pathname).toBe('/week/2027-01-09');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('من 9 لـ 15 يناير');
    expect(screen.queryByRole('link', { name: 'ادفع فاتورة النت' })).not.toBeInTheDocument();
    next.answer(aWeek({}, '2027-01-09'));
    expect(await screen.findByText(/مفيش مهام في خطة الأسبوع ده/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'الأسبوع ده' }));
    expect(router.state.location.pathname).toBe('/week');
  });

  it('names both months, and the year when it is another one', async () => {
    fakeApi({ week: aWeek({}, '2026-12-26'), listProjects: [aProject()], listTasks: [] });
    open('/week/2027-01-01');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('من 26 ديسمبر 2026 لـ 1 يناير');
    await screen.findByText('مفيش مهام في خطة الأسبوع ده.');
  });

  it('opens this week for an address that is not a date', async () => {
    fakeApi({ week: aWeek(), listProjects: [aProject()], listTasks: [] });
    const { router } = open('/week/2027-13-40');
    await screen.findByText(/مفيش مهام في خطة الأسبوع ده/);
    expect(router.state.location.pathname).toBe('/week');
  });

  it('says what each day came to, and marks a missed one', async () => {
    const week = aWeek();
    week.days[0] = { ...week.days[0]!, state: 'missed', plannedCount: 2 };
    week.days[1] = { ...week.days[1]!, state: 'active', plannedCount: 3, doneCount: 1, trackedSeconds: 4800 };
    fakeApi({ week, listProjects: [aProject()], listTasks: [] });
    open();
    const saturday = await day(/^السبت/);
    expect(await within(saturday).findByText('ما اشتغلتش فيه')).toBeInTheDocument();
    expect(within(saturday).getByText('مهمتين في الخطة')).toBeInTheDocument();
    const sunday = await day(/^الأحد/);
    expect(sunday).toHaveTextContent('3 مهام في الخطة');
    expect(sunday).toHaveTextContent('خلصت واحدة');
    expect(sunday).toHaveTextContent('اشتغلت 1 س 20 د');
  });

  it('names the repeating tasks to come, and counts their time in the day', async () => {
    const week = aWeek({ '2027-01-07': [aTask({ plannedDate: '2027-01-07', plannedMinutes: 270 })] });
    const { id, project } = aTask({ id: anId(5) });
    week.days[5]!.expected = [{ id, project, title: 'جيم', priority: 'normal', plannedMinutes: 60 }];
    fakeApi({ week, listProjects: [aProject()], listTasks: [] });
    open();
    const list = await screen.findByRole('list', { name: /^مهام متكررة جاية/ });
    expect(within(list).getByRole('link', { name: 'جيم' })).toHaveAttribute('href', `/tasks/${id}`);
    expect(await day(THU)).toHaveTextContent('محتاج 5 س 30 دأكتر من وقتك بـ 30 د');
  });

  it('adds a task to the day it was asked on, and only from today on', async () => {
    const server = fakeApi({ week: aWeek(), listProjects: [aProject()], listTasks: [], createTask: aTask() });
    open();
    expect(within(await day(/^الاثنين|^الإثنين/)).queryByRole('button', { name: /^ضيف مهمة/ })).not.toBeInTheDocument();
    await userEvent.click(within(await day(THU)).getByRole('button', { name: 'ضيف مهمة: الخميس 7 يناير' }));
    const field = within(await day(THU)).getByRole('textbox', { name: 'مهمة جديدة' });
    expect(field).toHaveFocus();
    await userEvent.type(field, 'اكشف على العربية{Enter}');
    await waitFor(() => expect(server.calls('createTask')[0]?.body).toEqual({ title: 'اكشف على العربية', plannedDate: '2027-01-07' }));
    await userEvent.keyboard('{Escape}');
    expect(field).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ضيف مهمة: الخميس 7 يناير' })).toHaveFocus();
  });

  it('keeps a title that is being written over midnight, and adds it to the new day', async () => {
    const server = fakeApi({ week: aWeek(), listProjects: [aProject()], listTasks: [], createTask: aTask() });
    open();
    await userEvent.click(within(await day(/^الثلاثاء/)).getByRole('button', { name: /^ضيف مهمة/ }));
    await userEvent.keyboard('اشتري لبن');
    vi.setSystemTime(new Date('2027-01-05T22:00:30Z'));
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(await day(/^الأربعاء.*النهارده/)).toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(server.calls('createTask')[0]?.body).toMatchObject({ title: 'اشتري لبن', plannedDate: '2027-01-06' }));
  });

  it('says what went wrong and tries again', async () => {
    const server = fakeApi({ week: refuse('OFFLINE'), listProjects: [aProject()], listTasks: [] });
    open();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('مش عارفين نوصل للسيرفر');
    server.answers.week = aWeek();
    await userEvent.click(within(alert).getByRole('button', { name: 'جرّب تاني' }));
    expect(await screen.findByText(/مفيش مهام في خطة الأسبوع ده/)).toBeInTheDocument();
    expect(alert).not.toBeInTheDocument();
  });

  it('brings today into view on a phone, once its tasks are there', async () => {
    vi.stubGlobal('innerWidth', 360);
    const seen: Element[] = [];
    fakeApi({ week: aWeek(), listProjects: [aProject()], listTasks: [] });
    Element.prototype.scrollIntoView = function () { seen.push(this); };
    open();
    await screen.findByText(/مفيش مهام في خطة الأسبوع ده/);
    expect(seen).toEqual([await day(/^الثلاثاء/)]);
  });
});

describe('dragging a task', () => {
  const task = aTask({ plannedDate: '2027-01-06' });

  it('moves it to the next day with the keyboard, at once, and announces it', async () => {
    layOut();
    const answer = later<Task[]>();
    const server = fakeApi({ week: aWeek({ '2027-01-06': [task] }), listProjects: [aProject()], listTasks: [], moveTasks: () => answer.promise });
    open();
    await pickUp(task.title);
    // Forward is to the left in Arabic.
    await press('{ArrowLeft}');
    expect(screen.getByText('«ادفع فاتورة النت» على الخميس 7 يناير.')).toBeInTheDocument();
    await press(' ');
    expect(within(await day(THU)).getByRole('button', { name: /بالأسهم$/ })).toHaveFocus();
    expect(within(await day(WED)).queryByRole('link', { name: task.title })).not.toBeInTheDocument();
    expect(server.calls('moveTasks')[0]?.body).toEqual({ taskIds: [task.id], toDate: '2027-01-07' });

    server.answers.week = aWeek({ '2027-01-07': [{ ...task, plannedDate: '2027-01-07' }] });
    answer.answer([]);
    expect(await screen.findByRole('button', { name: 'تراجع' })).toBeInTheDocument();
    expect(within(await day(THU)).getByRole('link', { name: task.title })).toBeInTheDocument();
  });

  it('puts it back when the server refuses', async () => {
    layOut();
    fakeApi({ week: aWeek({ '2027-01-06': [task] }), listProjects: [aProject()], listTasks: [], moveTasks: refuse('INTERNAL') });
    open();
    await pickUp(task.title);
    await press('{ArrowLeft}', ' ');
    expect(await screen.findByText(/حصلت مشكلة في السيرفر/)).toBeInTheDocument();
    expect(within(await day(WED)).getByRole('link', { name: task.title })).toBeInTheDocument();
  });

  it('never goes to a past day, and Escape leaves it where it was', async () => {
    layOut();
    const today = aTask({ plannedDate: '2027-01-05' });
    const server = fakeApi({ week: aWeek({ '2027-01-05': [today] }), listProjects: [aProject()], listTasks: [] });
    open();
    await pickUp(today.title);
    await press('{ArrowRight}');
    expect(screen.getByText('«ادفع فاتورة النت» على النهارده.')).toBeInTheDocument();
    await press('{ArrowLeft}', '{Escape}');
    expect(screen.getByText('النقل اتلغى، و«ادفع فاتورة النت» في مكانها.')).toBeInTheDocument();
    expect(server.calls('moveTasks')).toHaveLength(0);
  });

  it('goes back to the past day it was moved from today, and to no other', async () => {
    layOut();
    const moved = aTask({ plannedDate: '2027-01-05', postponedCount: 2 });
    const server = fakeApi({
      week: aWeek({ '2027-01-05': [moved] }),
      listProjects: [aProject()],
      listTasks: [],
      getTask: detail(moved, [
        { fromDate: '2027-01-03', toDate: '2027-01-05', createdAt: '2027-01-05T08:00:00Z' },
        { fromDate: '2027-01-02', toDate: '2027-01-03', createdAt: '2027-01-03T08:00:00Z' },
      ]),
      moveTasks: [],
    });
    open();
    await pickUp(moved.title);
    await waitFor(() => expect(server.calls('getTask')).toHaveLength(1));
    await settle();
    await press('{ArrowRight}', '{ArrowRight}', ' ');
    await waitFor(() => expect(server.calls('moveTasks')[0]?.body).toEqual({ taskIds: [moved.id], toDate: '2027-01-03' }));
    await screen.findByRole('button', { name: 'تراجع' });
  });

  it('works with a mouse, while a plain click on the row does not move it', async () => {
    layOut();
    const server = fakeApi({ week: aWeek({ '2027-01-06': [task] }), listProjects: [aProject()], listTasks: [], moveTasks: [] });
    open();
    const link = await screen.findByRole('link', { name: task.title });
    fireEvent.mouseDown(link, { button: 0, clientX: 250, clientY: 70 });
    fireEvent.mouseMove(document, { clientX: 252, clientY: 70 });
    fireEvent.mouseUp(document);
    expect(server.calls('moveTasks')).toHaveLength(0);
    fireEvent.mouseDown(link, { button: 0, clientX: 250, clientY: 70 });
    fireEvent.mouseMove(document, { clientX: 230, clientY: 70 });
    await settle();
    fireEvent.mouseMove(document, { clientX: 50, clientY: 200 });
    await settle();
    fireEvent.mouseUp(document);
    await waitFor(() => expect(server.calls('moveTasks')[0]?.body).toEqual({ taskIds: [task.id], toDate: '2027-01-08' }));
    await screen.findByRole('button', { name: 'تراجع' });
  });

  it.each(['mouse', 'touch'])('does not start from a dialog of the row, with %s', async (kind) => {
    layOut();
    const server = fakeApi({ week: aWeek({ '2027-01-06': [task] }), listProjects: [aProject()], listTasks: [], moveTasks: [] });
    open();
    await userEvent.click(await screen.findByRole('button', { name: `خيارات «${task.title}»` }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'اختار يوم' }));
    const field = await screen.findByLabelText('اليوم');
    const at = (clientX: number) => ({ clientX, clientY: 70 });
    if (kind === 'mouse') {
      fireEvent.mouseDown(field, { button: 0, ...at(250) });
      fireEvent.mouseMove(document, at(230));
      await settle();
      fireEvent.mouseMove(document, at(50));
      await settle();
      fireEvent.mouseUp(document);
    } else {
      fireEvent.touchStart(field, { touches: [at(250)], changedTouches: [at(250)] });
      await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
      fireEvent.touchMove(field, { touches: [at(50)], changedTouches: [at(50)] });
      await settle();
      fireEvent.touchEnd(field, { changedTouches: [at(50)] });
    }
    await settle();
    expect(server.calls('moveTasks')).toHaveLength(0);
  });

  it('is not offered for a finished task', async () => {
    fakeApi({
      week: aWeek({ '2027-01-05': [aTask({ status: 'done', completedAt: '2027-01-05T09:00:00Z' })] }),
      listProjects: [aProject()],
      listTasks: [],
    });
    open();
    // Planned for no day, it stands on the day it was finished.
    expect(await within(await day(/^الثلاثاء/)).findByRole('link', { name: task.title })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /بالأسهم$/ })).not.toBeInTheDocument();
  });

  it('explains itself in English too, where forward is to the right', async () => {
    layOut();
    setLocale('en');
    fakeApi({ week: aWeek({ '2027-01-06': [task] }), listProjects: [aProject()], listTasks: [] });
    open('/week', aUser({ locale: 'en' }));
    const handle = await screen.findByRole('button', { name: `Move “${task.title}” with the arrow keys` });
    expect(handle).toHaveAccessibleDescription(/^Press Space to pick the task up/);
    handle.focus();
    await press(' ', '{ArrowRight}');
    expect(screen.getByText(`“${task.title}” is over: Thursday 7 January.`)).toBeInTheDocument();
    await press('{Escape}');
  });
});

describe('tasks without a day', () => {
  const lesson = aTask({ id: anId(5), title: 'الدرس 5', project: inCourse });

  it('are those of one project, the inbox first', async () => {
    const server = fakeApi({
      week: aWeek(),
      listProjects: [course, aProject()],
      listTasks: ({ query }) => (query?.projectId === course.id ? [lesson] : []),
    });
    open();
    expect(await screen.findByText(/^مفيش مهام من غير يوم في/)).toBeInTheDocument();
    expect(server.calls('listTasks')[0]?.query).toEqual({ projectId: anId(900), state: 'open', scheduled: 'false' });
    const picker = screen.getByRole('combobox', { name: 'المشروع أو الكورس' });
    expect(within(picker).getAllByRole('option').map((option) => option.textContent)).toEqual(['متفرقات', 'كورس SQL']);
    await userEvent.selectOptions(picker, 'كورس SQL');
    expect(await screen.findByRole('link', { name: 'الدرس 5' })).toBeInTheDocument();
  });

  it('stay those of the chosen project, unfolded, in another week and after a look at a task', async () => {
    fakeApi({
      week: ({ params }) => aWeek({}, params.date),
      listProjects: [course, aProject()],
      listTasks: ({ query }) => (query?.projectId === course.id ? [lesson] : []),
    });
    const { router } = open();
    const picker = () => screen.findByRole('combobox', { name: 'المشروع أو الكورس' });
    await userEvent.selectOptions(await picker(), 'كورس SQL');
    expect(router.state.location.search).toBe(`?from=${course.id}`);
    await userEvent.click(screen.getByRole('link', { name: 'الأسبوع اللي بعده' }));
    expect(router.state.location).toMatchObject({ pathname: '/week/2027-01-09', search: `?from=${course.id}` });
    await userEvent.click(await screen.findByRole('link', { name: 'الدرس 5' }));
    expect(router.state.location.pathname).toBe(`/tasks/${lesson.id}`);
    await act(() => router.navigate(-1));
    expect(await picker()).toHaveValue(course.id);
    expect(screen.getByRole('button', { name: 'اقفل' })).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(screen.getByRole('link', { name: 'الأسبوع ده' }));
    expect(router.state.location).toMatchObject({ pathname: '/week', search: `?from=${course.id}` });
  });

  it('are still unfolded after a look at a task of the inbox', async () => {
    fakeApi({ week: aWeek(), listProjects: [aProject()], listTasks: [aTask()] });
    const { router } = open();
    const link = await screen.findByRole('link', { name: 'ادفع فاتورة النت' });
    await userEvent.click(screen.getByRole('button', { name: 'اعرض المهام' }));
    await userEvent.click(link);
    await act(() => router.navigate(-1));
    expect(await screen.findByRole('button', { name: 'اقفل' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('come in steps, from the first one again for another project', async () => {
    const many = (project: Task['project'], first: number) =>
      Array.from({ length: 70 }, (_, n) => aTask({ id: anId(first + n), title: `مهمة ${first + n}`, project }));
    fakeApi({
      week: aWeek(),
      listProjects: [course, aProject()],
      listTasks: ({ query }) => (query?.projectId === course.id ? many(inCourse, 1000) : many(aTask().project, 2000)),
    });
    open();
    const rows = async () => within(await screen.findByRole('list', { name: 'مهام من غير يوم' })).getAllByRole('listitem');
    expect(await rows()).toHaveLength(50);
    await userEvent.click(screen.getByRole('button', { name: 'اعرض 20 كمان' }));
    expect(await rows()).toHaveLength(70);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'المشروع أو الكورس' }), 'كورس SQL');
    await screen.findByRole('link', { name: 'مهمة 1000' });
    expect(await rows()).toHaveLength(50);
    await userEvent.click(screen.getByRole('button', { name: 'اعرض 20 كمان' }));
    // This list is still loaded, so it stands there at once.
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'المشروع أو الكورس' }), 'متفرقات');
    await screen.findByRole('link', { name: 'مهمة 2000' });
    expect(await rows()).toHaveLength(50);
  });

  it('go to a day of the week from the menu, at once and only once on the screen', async () => {
    const loose = aTask();
    const answer = later<Week>();
    const server = fakeApi({
      week: aWeek(),
      listProjects: [aProject()],
      listTasks: [loose],
      moveTasks: () => {
        server.answers.week = aWeek({ '2027-01-07': [{ ...loose, plannedDate: '2027-01-07' }] });
        server.answers.listTasks = () => answer.promise.then(() => []);
        return [];
      },
    });
    open();
    await userEvent.click(await screen.findByRole('button', { name: `حط «${loose.title}» في يوم` }));
    const offered = (await screen.findAllByRole('menuitem')).map((item) => item.textContent);
    expect(offered).toEqual(['النهارده', 'بكرة', 'الخميس 7 يناير', 'الجمعة 8 يناير', 'اختار يوم']);
    await userEvent.click(screen.getByRole('menuitem', { name: 'الخميس 7 يناير' }));
    expect(await within(await day(THU)).findByRole('link', { name: loose.title })).toBeInTheDocument();
    // The week is fresh and the list is not yet.
    await waitFor(() => expect(server.calls('week')).toHaveLength(2));
    await settle();
    expect(screen.getAllByRole('link', { name: loose.title })).toHaveLength(1);
    answer.answer(aWeek());
    await screen.findByRole('button', { name: 'تراجع' });
    expect(within(await day(THU)).getByRole('link', { name: loose.title })).toBeInTheDocument();
  });

  it('can be dragged onto a day', async () => {
    layOut();
    const loose = aTask();
    const server = fakeApi({ week: aWeek(), listProjects: [aProject()], listTasks: [loose], moveTasks: [] });
    open();
    await pickUp(loose.title);
    await press('{ArrowLeft}');
    expect(screen.getByText('«ادفع فاتورة النت» على النهارده.')).toBeInTheDocument();
    await press('{ArrowLeft}', ' ');
    await waitFor(() => expect(server.calls('moveTasks')[0]?.body).toEqual({ taskIds: [loose.id], toDate: '2027-01-06' }));
    await screen.findByRole('button', { name: 'تراجع' });
  });
});
