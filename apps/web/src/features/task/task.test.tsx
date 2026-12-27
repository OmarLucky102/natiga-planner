import type { TaskDetail, TimeEntry } from '@life/contract';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aTask, anId, fakeApi, refuse, renderApp, renderScreen } from '@/app/testing';
import TaskPage from './TaskPage';

const NOW = '2027-01-05T10:00:00Z';
beforeEach(() => { vi.useFakeTimers({ now: new Date(NOW), toFake: ['Date'] }); });
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '');
});

const aDetail = (parts: Partial<TaskDetail> = {}): TaskDetail => ({
  ...aTask(), note: null, createdAt: '2027-01-01T08:00:00Z', entries: [], postponements: [], ...parts,
});
const anEntry = (n: number, startedAt: string, endedAt: string | null): TimeEntry => ({ id: anId(n), taskId: anId(1), startedAt, endedAt });

type Answers = Parameters<typeof fakeApi>[0];
/** A server that keeps the task, applies `updateTask` to it and answers with it. */
function serve(task: TaskDetail, answers: Answers = {}) {
  const server = fakeApi({
    getTask: () => task,
    listProjects: [],
    updateTask: ({ body }) => (task = { ...task, ...(body as Partial<TaskDetail>) }),
    ...answers,
  });
  return server;
}
const open = (id = anId(1)) => renderScreen(<TaskPage />, { route: '/tasks/:id', path: `/tasks/${id}` });
const press = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }));
async function rewrite(label: string, text: string) {
  const field = await screen.findByLabelText(label);
  await userEvent.clear(field);
  if (text) await userEvent.type(field, text);
  return field;
}
/** Whether the browser would ask before closing or reloading the page now. */
const leavingAsks = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
const setTime = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('fields', () => {
  it('save when they are left, and say so', async () => {
    const server = serve(aDetail());
    open();
    await rewrite('اسم المهمة', 'ادفع الكهربا');
    expect(server.calls('updateTask')).toHaveLength(0);
    await userEvent.tab();
    expect(await screen.findByText('اتحفظ')).toBeInTheDocument();
    expect(server.calls('updateTask').map((call) => call.body)).toEqual([{ title: 'ادفع الكهربا' }]);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('ادفع الكهربا');
  });

  it('send nothing when nothing changed', async () => {
    const server = serve(aDetail());
    open();
    await userEvent.click(await screen.findByLabelText('اسم المهمة'));
    await userEvent.type(screen.getByLabelText('ملاحظة'), '  ');
    await userEvent.tab();
    expect(server.calls('updateTask')).toHaveLength(0);
  });

  it('keep the typed text when saving fails, and send it on another try', async () => {
    const server = serve(aDetail(), { updateTask: refuse('OFFLINE') });
    open();
    const field = await rewrite('ملاحظة', 'رقم العداد 512');
    await userEvent.tab();
    expect(await screen.findByText('ما اتحفظش')).toBeInTheDocument();
    expect(field).toHaveValue('رقم العداد 512');
    expect(field).toHaveAccessibleDescription(/مش عارفين نوصل للسيرفر/);
    server.answers.updateTask = aTask({ hasNote: true });
    server.answers.getTask = aDetail({ note: 'رقم العداد 512' });
    await press('جرّب تاني');
    expect(await screen.findByText('اتحفظ')).toBeInTheDocument();
    expect(server.calls('updateTask').at(-1)?.body).toEqual({ note: 'رقم العداد 512' });
  });

  it('do not lose what is typed while the save before it is under way', async () => {
    let answer = () => {};
    const waiting = new Promise<void>((resolve) => { answer = resolve; });
    const server = serve(aDetail(), {
      updateTask: async ({ body }) => { await waiting; return aTask(body as Partial<TaskDetail>); },
    });
    open();
    const field = await rewrite('اسم المهمة', 'واحد');
    await userEvent.tab();
    await userEvent.type(field, ' اتنين');
    server.answers.getTask = aDetail({ title: 'واحد' });
    answer();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('واحد'));
    expect(field).toHaveValue('واحد اتنين');
    await userEvent.tab();
    await waitFor(() => expect(server.calls('updateTask').at(-1)?.body).toEqual({ title: 'واحد اتنين' }));
    server.answers.getTask = aDetail({ title: 'واحد اتنين' });
    await screen.findByText('اتحفظ');
  });

  it('explain what is wrong instead of sending it', async () => {
    const server = serve(aDetail());
    open();
    await rewrite('لينك', 'example');
    const estimate = await rewrite('الوقت المتوقع بالدقايق', '2000');
    const name = await rewrite('اسم المهمة', '');
    await userEvent.tab();
    expect(screen.getByLabelText('لينك')).toHaveAccessibleDescription(/https:\/\/example.com/);
    expect(estimate).toHaveAccessibleDescription(/من 1 لـ 1440/);
    expect(name).toBeInvalid();
    expect(server.calls('updateTask')).toHaveLength(0);
  });

  it('take minutes in Arabic digits, and an empty field as no estimate', async () => {
    const server = serve(aDetail({ plannedMinutes: 20 }));
    open();
    await rewrite('الوقت المتوقع بالدقايق', '٩٠');
    expect(screen.getByText('يعني 1 س 30 د.')).toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    await screen.findByText('اتحفظ');
    await rewrite('الوقت المتوقع بالدقايق', '');
    await userEvent.tab();
    await waitFor(() => expect(server.calls('updateTask').map((call) => call.body)).toEqual([{ plannedMinutes: 90 }, { plannedMinutes: null }]));
    await screen.findByText('اتحفظ');
  });

  it('save an unfinished edit when the screen is taken away, and say when that fails', async () => {
    const server = serve(aDetail(), { updateTask: refuse('OFFLINE') });
    const { router } = open();
    await rewrite('ملاحظة', 'مهم');
    await router.navigate('/elsewhere');
    expect(await screen.findByText(/تعديلك في .* ما اتحفظش/)).toBeInTheDocument();
    expect(server.calls('updateTask')[0]?.body).toEqual({ note: 'مهم' });
  });

  it('save an unfinished edit when the page is hidden, which also comes before a reload', async () => {
    const server = serve(aDetail());
    open();
    await rewrite('ملاحظة', 'مهم');
    expect(leavingAsks()).toBe(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(server.calls('updateTask')).toHaveLength(0);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(await screen.findByText('اتحفظ')).toBeInTheDocument();
    expect(server.calls('updateTask').map((call) => call.body)).toEqual([{ note: 'مهم' }]);
  });

  it('save an edit that rests for half a minute, while the cursor is still in it', async () => {
    const server = serve(aDetail());
    open();
    await screen.findByLabelText('ملاحظة');
    vi.useFakeTimers({ now: new Date(NOW), toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    fireEvent.change(screen.getByLabelText('ملاحظة'), { target: { value: 'مهم' } });
    vi.advanceTimersByTime(29_000);
    expect(server.calls('updateTask')).toHaveLength(0);
    vi.advanceTimersByTime(2_000);
    vi.useFakeTimers({ now: new Date(NOW), toFake: ['Date'] });
    await waitFor(() => expect(server.calls('updateTask').map((call) => call.body)).toEqual([{ note: 'مهم' }]));
  });

  it('make the browser ask before closing only while an edit may be lost', async () => {
    let answer = () => {};
    const waiting = new Promise<void>((resolve) => { answer = resolve; });
    const server = serve(aDetail(), { updateTask: async () => { await waiting; return refuse('OFFLINE'); } });
    open();
    const field = await rewrite('ملاحظة', 'مهم');
    await userEvent.tab();
    expect(leavingAsks()).toBe(true);
    answer();
    await screen.findByText('ما اتحفظش');
    expect(leavingAsks()).toBe(true);
    server.answers.updateTask = aTask({ hasNote: true });
    server.answers.getTask = aDetail({ note: 'مهم' });
    await press('جرّب تاني');
    await screen.findByText('اتحفظ');
    expect(leavingAsks()).toBe(false);
    fireEvent.change(field, { target: { value: 'م'.repeat(5001) } });
    expect(leavingAsks()).toBe(true);
  });

  it('never carry over to another task', async () => {
    const other = aDetail({ id: anId(2), title: 'التانية' });
    const server = fakeApi({
      getTask: ({ params }) => (params.id === anId(1) ? aDetail() : other), listProjects: [], updateTask: aTask(),
    });
    renderScreen(<><Link to={`/tasks/${anId(2)}`}>روح</Link><TaskPage /></>, { route: '/tasks/:id', path: `/tasks/${anId(1)}` });
    await rewrite('اسم المهمة', 'معدّلة');
    await userEvent.click(screen.getByRole('link', { name: 'روح' }));
    await waitFor(() => expect(screen.getByLabelText('اسم المهمة')).toHaveValue('التانية'));
    expect(server.calls('updateTask').map((call) => call.params.id)).toEqual([anId(1)]);
  });

  it('move an open task by its day, with an undo', async () => {
    const task = aDetail({ plannedDate: '2027-01-03' });
    const server = serve(task, { moveTasks: [task] });
    open();
    expect(await screen.findByText('متأخرة من الأحد 3 يناير')).toBeInTheDocument();
    await press(/^اليوم:/);
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'بكرة' }));
    expect(await screen.findByRole('button', { name: 'تراجع' })).toBeInTheDocument();
    expect(server.calls('moveTasks')[0]?.body).toEqual({ taskIds: [anId(1)], toDate: '2027-01-06' });
  });
});

describe('a finished task', () => {
  const finished = aDetail({ status: 'done', completedAt: '2027-01-05T08:15:20Z' });

  it('can have its finish time corrected, but not to the future', async () => {
    const server = serve(finished);
    open();
    expect(await screen.findByText(/^خلصت النهارده الساعة 10:15/)).toBeInTheDocument();
    await press('غيّر الوقت');
    setTime('الساعة', '12:01');
    await press('احفظ');
    expect(screen.getByLabelText('الساعة')).toHaveAccessibleDescription('الوقت ده لسه ما جاش. اختار وقت فات.');
    expect(server.calls('updateTask')).toHaveLength(0);
    setTime('اليوم', '2027-01-04');
    setTime('الساعة', '23:30');
    await press('احفظ');
    expect(await screen.findByText(/^خلصت امبارح الساعة 11:30/)).toBeInTheDocument();
    expect(server.calls('updateTask')[0]?.body).toEqual({ completedAt: '2027-01-04T21:30:00.000Z' });
  });

  it('can be reopened, and has no Start that would do it silently', async () => {
    const server = serve(finished, { reopenTask: () => { server.answers.getTask = aDetail(); return aTask(); } });
    open();
    expect(await screen.findByRole('button', { name: 'افتحها تاني' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^ابدأ/ })).not.toBeInTheDocument();
    await press('افتحها تاني');
    expect(await screen.findByRole('button', { name: /^ابدأ/ })).toBeInTheDocument();
    await waitFor(() => expect(server.calls('getTask')).toHaveLength(2));
  });
});

describe('sessions', () => {
  it('are grouped by the local day they began, and say when they end on another day', async () => {
    serve(aDetail({
      status: 'started', trackedSeconds: 9000,
      entries: [
        anEntry(11, '2027-01-04T22:30:00Z', '2027-01-04T23:00:00Z'),
        anEntry(12, '2027-01-04T21:00:00Z', '2027-01-04T22:15:00Z'),
      ],
    }));
    open();
    const today = await screen.findByRole('list', { name: 'النهارده' });
    expect(within(today).getAllByRole('listitem')).toHaveLength(1);
    expect(today).toHaveTextContent('12:30');
    const yesterday = screen.getByRole('list', { name: 'امبارح' });
    expect(yesterday).toHaveTextContent(/11:00.*النهارده 12:15/);
    expect(yesterday).toHaveTextContent('1 س 15 د');
  });

  it('can be added over midnight', async () => {
    const server = serve(aDetail(), { createEntry: anEntry(11, NOW, NOW) });
    open();
    await press('ضيف جلسة');
    setTime('يوم البداية', '2027-01-03');
    setTime('من الساعة', '23:00');
    setTime('لحد الساعة', '01:00');
    expect(screen.getByText('المدة 2 س، وبتخلص امبارح')).toBeInTheDocument();
    await press('احفظ');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.calls('createEntry')[0]?.body).toEqual({ startedAt: '2027-01-03T21:00:00.000Z', endedAt: '2027-01-03T23:00:00.000Z' });
  });

  it('are not sent incomplete, without length or in the future', async () => {
    const server = serve(aDetail());
    open();
    await press('ضيف جلسة');
    await press('احفظ');
    expect(screen.getByLabelText('من الساعة')).toHaveFocus();
    expect(screen.getByLabelText('لحد الساعة')).toHaveAccessibleDescription('اكتب خلصت الساعة كام.');
    setTime('من الساعة', '09:00');
    setTime('لحد الساعة', '09:00');
    await press('احفظ');
    expect(screen.getByLabelText('لحد الساعة')).toHaveAccessibleDescription('النهاية لازم تكون بعد البداية.');
    setTime('لحد الساعة', '08:00');
    await press('احفظ');
    expect(screen.getByLabelText('لحد الساعة')).toHaveAccessibleDescription('الوقت ده لسه ما جاش. اختار وقت فات.');
    expect(server.calls('createEntry')).toHaveLength(0);
  });

  it('stay open with what was typed when the server finds an overlap', async () => {
    serve(aDetail(), { createEntry: refuse('ENTRY_OVERLAP') });
    open();
    await press('ضيف جلسة');
    setTime('من الساعة', '09:00');
    setTime('لحد الساعة', '10:00');
    await press('احفظ');
    expect(await screen.findByRole('alert')).toHaveTextContent('الوقت ده داخل في جلسة تانية');
    expect(screen.getByLabelText('من الساعة')).toHaveValue('09:00');
  });

  it('keep the seconds of the end that was not corrected', async () => {
    const entry = anEntry(11, '2027-01-05T07:00:42Z', '2027-01-05T09:30:10Z');
    const server = serve(aDetail({ entries: [entry] }), { updateEntry: entry });
    open();
    await press(/^عدّل جلسة/);
    setTime('لحد الساعة', '10:00');
    await press('احفظ');
    await waitFor(() => expect(server.calls('updateEntry')[0]?.body).toEqual({
      startedAt: '2027-01-05T07:00:42.000Z', endedAt: '2027-01-05T08:00:00.000Z',
    }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('left running for days show their end day, so correcting the start does not cut them short', async () => {
    const entry = anEntry(11, '2027-01-02T08:00:00Z', '2027-01-04T10:00:00Z');
    const server = serve(aDetail({ entries: [entry] }), { updateEntry: entry });
    open();
    await press(/^عدّل جلسة/);
    expect(screen.getByLabelText('يوم النهاية')).toHaveValue('2027-01-04');
    setTime('من الساعة', '11:00');
    await press('احفظ');
    await waitFor(() => expect(server.calls('updateEntry')[0]?.body).toEqual({
      startedAt: '2027-01-02T09:00:00.000Z', endedAt: '2027-01-04T10:00:00.000Z',
    }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('that still run can have the start corrected without being ended', async () => {
    const entry = anEntry(11, '2027-01-05T09:00:00Z', null);
    const server = serve(aDetail({ status: 'running', runningSince: entry.startedAt, entries: [entry] }), { updateEntry: entry });
    open();
    await press(/^عدّل جلسة/);
    setTime('من الساعة', '10:30');
    await press('احفظ');
    await waitFor(() => expect(server.calls('updateEntry')[0]?.body).toEqual({ startedAt: '2027-01-05T08:30:00.000Z' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keep the focus on the session that was corrected, also under another day', async () => {
    const entry = anEntry(11, '2027-01-04T07:00:00Z', '2027-01-04T08:00:00Z');
    const moved = anEntry(11, '2027-01-03T07:00:00Z', '2027-01-03T08:00:00Z');
    const server = serve(aDetail({ entries: [entry] }), {
      updateEntry: () => { server.answers.getTask = aDetail({ entries: [moved] }); return moved; },
    });
    open();
    await press(/^عدّل جلسة/);
    const [from] = screen.getAllByLabelText(/^(اليوم|يوم البداية)$/).slice(-1);
    fireEvent.change(from!, { target: { value: '2027-01-03' } });
    await press('احفظ');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: /^عدّل جلسة/ })).toHaveFocus());
  });

  it('are deleted only after asking', async () => {
    const entry = anEntry(11, '2027-01-05T07:00:00Z', '2027-01-05T08:00:00Z');
    const server = serve(aDetail({ entries: [entry] }), {
      deleteEntry: () => { server.answers.getTask = aDetail(); return undefined; },
    });
    open();
    await press(/^امسح جلسة/);
    expect(server.calls('deleteEntry')).toHaveLength(0);
    await press('امسح');
    expect(await screen.findByText(/^مفيش وقت مسجّل/)).toBeInTheDocument();
    expect(server.calls('deleteEntry')[0]?.params).toEqual({ id: anId(11) });
    await waitFor(() => expect(screen.getByRole('button', { name: 'ضيف جلسة' })).toHaveFocus());
  });
});

describe('the page', () => {
  it('lists postponements with where the task went', async () => {
    serve(aDetail({
      postponements: [
        { fromDate: '2027-01-04', toDate: null, createdAt: NOW },
        { fromDate: '2027-01-02', toDate: '2027-01-04', createdAt: NOW },
      ],
    }));
    open();
    const items = within(await screen.findByRole('list', { name: 'التأجيلات' })).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['كانت امبارح، وبقت من غير يوم.', 'كانت السبت 2 يناير، وبقت امبارح.']);
  });

  it('asks before deleting, then goes back to where the person came from', async () => {
    const server = serve(aDetail(), {
      deleteTask: () => { server.answers.getTask = refuse('NOT_FOUND'); return undefined; },
    });
    const { router } = renderScreen(<TaskPage />, { route: '/tasks/:id', path: '/week/2027-01-02' });
    await router.navigate(`/tasks/${anId(1)}`);
    // The router of a test keeps no browser history, so this is what the real one would have written.
    window.history.replaceState({ idx: 1 }, '');
    await press('امسح المهمة');
    expect(server.calls('deleteTask')).toHaveLength(0);
    await press('امسح');
    await waitFor(() => expect(router.state.location.pathname).toBe('/week/2027-01-02'));
  });

  it('goes to Today after deleting a task that was opened by its address', async () => {
    const server = serve(aDetail(), { deleteTask: undefined });
    const { router } = open();
    await press('امسح المهمة');
    await press('امسح');
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(server.calls('deleteTask')).toHaveLength(1);
  });

  it('goes to Today after deleting a task that was opened by its address through signing in', async () => {
    serve(aDetail(), { deleteTask: undefined });
    const { router } = renderScreen(<TaskPage />, { route: '/tasks/:id', path: '/login' });
    await router.navigate(`/tasks/${anId(1)}`, { replace: true });
    window.history.replaceState({ idx: 0 }, '');
    await press('امسح المهمة');
    await press('امسح');
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('says that a deleted task does not exist', async () => {
    fakeApi({ getTask: refuse('NOT_FOUND'), listProjects: [] });
    open();
    expect(await screen.findByRole('heading', { name: 'الصفحة دي مش موجودة' })).toBeInTheDocument();
  });

  it('opens inside the app, and offers another try when it does not load', async () => {
    const task = aTask();
    const server = fakeApi({
      getTask: refuse('INTERNAL'), listProjects: [],
      today: {
        date: '2027-01-05', summary: { date: '2027-01-05', state: 'open', trackedSeconds: 0, doneCount: 0, plannedCount: 0 },
        running: null, tasks: [], overdue: [], attention: [], suggestions: [],
      },
    });
    renderApp(`/tasks/${task.id}`);
    const again = await screen.findByRole('button', { name: 'جرّب تاني' });
    server.answers.getTask = aDetail();
    await userEvent.click(again);
    expect(await screen.findByRole('heading', { name: task.title })).toBeInTheDocument();
  });
});
