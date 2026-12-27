import type { Task } from '@life/contract';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useParams } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { anId, aTask, aUser, fakeApi, hear, refuse, renderScreen } from '@/app/testing';
import { useApi } from '@/lib/data';
import { AddTaskLine } from './AddTaskLine';
import { DayLoad } from './DayLoad';
import { useShownTasks } from './guesses';
import { LiveTimer } from './LiveTimer';
import { TaskList } from './TaskList';
import { useTaskActions } from './useTaskActions';

const NOW = new Date('2027-01-05T10:00:00Z');
beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); });

/** A screen like the real ones: loads its tasks, and gets them again after every change. */
function Tasks(row: { showProject?: boolean; showDay?: boolean }) {
  const tasks = useApi('listTasks', {});
  return tasks.data ? <TaskList label="tasks" tasks={tasks.data} {...row} /> : null;
}

/** A promise that the test settles itself, to look at the screen while the server is still thinking. */
function later<T>() {
  let answer: (value: T) => void = () => {};
  const promise = new Promise<T>((resolve) => { answer = resolve; });
  return { promise, answer };
}

const check = (title = 'ادفع فاتورة النت') => screen.findByRole('checkbox', { name: `خلصت «${title}»` });
const openMenu = async () => userEvent.click(await screen.findByRole('button', { name: /^خيارات/ }));
const choose = async (name: string) => userEvent.click(await screen.findByRole('menuitem', { name }));

describe('finishing a task', () => {
  it('is heard at once, and reopening it is not', async () => {
    const heard = hear();
    const done = aTask({ status: 'done', completedAt: NOW.toISOString() });
    const server = fakeApi({ listTasks: [aTask()], completeTask: () => { server.answers.listTasks = [done]; return done; }, reopenTask: aTask() });
    renderScreen(<Tasks />);
    await userEvent.click(await check());
    expect(heard).toEqual(['done']);
    await screen.findByRole('button', { name: 'تراجع' });
    await userEvent.click(await check());
    await waitFor(() => expect(server.calls('reopenTask')).toHaveLength(1));
    expect(heard).toEqual(['done']);
  });

  it('shows at once, offers an undo, and the undo reopens it', async () => {
    const task = aTask();
    const done = aTask({ status: 'done', completedAt: NOW.toISOString() });
    const answer = later<Task>();
    const server = fakeApi({
      listTasks: [task],
      completeTask: () => answer.promise,
      reopenTask: () => { server.answers.listTasks = [task]; return task; },
    });
    renderScreen(<Tasks />);
    await userEvent.click(await check());
    expect(await check()).toBeChecked();
    expect(screen.queryByRole('button', { name: /^ابدأ/ })).not.toBeInTheDocument();
    expect(screen.queryByText('تراجع')).not.toBeInTheDocument();

    server.answers.listTasks = [done];
    answer.answer(done);
    await userEvent.click(await screen.findByRole('button', { name: 'تراجع' }));
    expect(await check()).not.toBeChecked();
    await waitFor(() => expect(server.calls('listTasks')).toHaveLength(3));
    expect(await screen.findByRole('button', { name: 'ابدأ «ادفع فاتورة النت»' })).toBeInTheDocument();
  });

  it('never flickers back to unfinished while the fresh list arrives', async () => {
    const seen: (string | null)[] = [];
    const server = fakeApi({
      listTasks: [aTask()],
      completeTask: () => {
        server.answers.listTasks = [aTask({ status: 'done', completedAt: NOW.toISOString() })];
        return aTask({ status: 'done' });
      },
    });
    renderScreen(<Tasks />);
    const box = await check();
    const watcher = new MutationObserver(() => seen.push(box.getAttribute('aria-checked')));
    watcher.observe(box, { attributes: true, attributeFilter: ['aria-checked'] });
    await userEvent.click(box);
    await screen.findByText('تراجع');
    await waitFor(() => expect(server.calls('listTasks')).toHaveLength(2));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(seen).toEqual(['true']);
    expect(box).toBeChecked();
  });

  it('is taken back when the server refuses, without waiting for the list, and says why', async () => {
    const reload = later<Task[]>();
    const server = fakeApi({ listTasks: [aTask()], completeTask: refuse('NOT_FOUND') });
    renderScreen(<Tasks />);
    const box = await check();
    server.answers.listTasks = () => reload.promise;
    await userEvent.click(box);
    expect(await screen.findByText('الحاجة دي مش موجودة، يمكن اتمسحت.')).toBeInTheDocument();
    expect(box).not.toBeChecked();
    expect(screen.queryByText('تراجع')).not.toBeInTheDocument();
    reload.answer([]);
    await waitFor(() => expect(box).not.toBeInTheDocument());
  });

  it('pressed twice quickly ends open, and asks the server in the same order', async () => {
    const order: string[] = [];
    const slow = later<Task>();
    fakeApi({
      listTasks: [aTask()],
      completeTask: () => { order.push('complete'); return slow.promise; },
      reopenTask: () => { order.push('reopen'); return aTask(); },
    });
    renderScreen(<Tasks />);
    const box = await check();
    await userEvent.click(box);
    await userEvent.click(box);
    expect(box).not.toBeChecked();
    expect(order).toEqual(['complete']);
    slow.answer(aTask({ status: 'done' }));
    await waitFor(() => expect(order).toEqual(['complete', 'reopen']));
    expect(box).not.toBeChecked();
  });
});

describe('starting a task', () => {
  const first = aTask({ id: anId(1), title: 'مذاكرة', status: 'running', trackedSeconds: 60, runningSince: '2027-01-05T09:55:00Z' });
  const second = aTask({ id: anId(2), title: 'رياضة' });

  it('pauses the one that was running, on the screen as on the server', async () => {
    const answer = later<Task>();
    fakeApi({ listTasks: [first, second], startTask: () => answer.promise });
    renderScreen(<Tasks />);
    await userEvent.click(await screen.findByRole('button', { name: 'ابدأ «رياضة»' }));
    expect(screen.getByRole('button', { name: 'وقّف «رياضة»' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ابدأ «مذاكرة»' })).toBeInTheDocument();
    expect(screen.getAllByRole('timer')).toHaveLength(1);
    expect(screen.getByText('اشتغلت 6 د')).toBeInTheDocument();
    answer.answer(second);
  });

  it('keeps the focus on the button when it turns into Pause', async () => {
    const answer = later<Task>();
    fakeApi({ listTasks: [second], startTask: () => answer.promise });
    renderScreen(<Tasks />);
    const button = await screen.findByRole('button', { name: 'ابدأ «رياضة»' });
    button.focus();
    await userEvent.keyboard('{Enter}');
    expect(button).toHaveAccessibleName('وقّف «رياضة»');
    expect(button).toHaveFocus();
    answer.answer(second);
  });
});

describe('moving tasks', () => {
  it('sends a task to tomorrow from the menu', async () => {
    const task = aTask({ plannedDate: '2027-01-05' });
    const server = fakeApi({ listTasks: [task], moveTasks: [task] });
    renderScreen(<Tasks />);
    await openMenu();
    expect(screen.queryByRole('menuitem', { name: 'النهارده' })).not.toBeInTheDocument();
    await choose('بكرة');
    expect(await screen.findByText('المهمة بقت بكرة')).toBeInTheDocument();
    expect(server.calls('moveTasks').map((call) => call.body)).toEqual([{ taskIds: [task.id], toDate: '2027-01-06' }]);
  });

  it('undo returns every task to its own earlier day, also after its row is gone', async () => {
    const tasks = [
      aTask({ id: anId(1), title: 'أ', plannedDate: '2027-01-02' }),
      aTask({ id: anId(2), title: 'ب', plannedDate: '2027-01-03' }),
      aTask({ id: anId(3), title: 'ج', plannedDate: '2027-01-02' }),
      aTask({ id: anId(4), title: 'د', plannedDate: '2027-01-05' }),
      aTask({ id: anId(5), title: 'هـ', plannedDate: '2027-01-02', status: 'done' }),
    ];
    function MoveAll() {
      const { move } = useTaskActions();
      return <button type="button" onClick={() => void move(tasks, '2027-01-05')}>move all</button>;
    }
    function Screen() {
      const late = useApi('listTasks', {});
      return late.data?.length ? <MoveAll /> : null;
    }
    const server = fakeApi({ listTasks: tasks, moveTasks: () => { server.answers.listTasks = []; return []; } });
    renderScreen(<Screen />);
    await userEvent.click(await screen.findByText('move all'));
    expect(await screen.findByText('3 مهام بقوا النهارده')).toBeInTheDocument();
    expect(screen.queryByText('move all')).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('تراجع'));
    await waitFor(() => expect(server.calls('moveTasks')).toHaveLength(3));
    expect(server.calls('moveTasks').map((call) => call.body)).toEqual([
      { taskIds: [anId(1), anId(2), anId(3)], toDate: '2027-01-05' },
      { taskIds: [anId(1), anId(3)], toDate: '2027-01-02', undo: true },
      { taskIds: [anId(2)], toDate: '2027-01-03', undo: true },
    ]);
  });

  it('undo is an ordinary move for a task that got a postponement taken back, so that it is written again', async () => {
    const [first, second] = [1, 2].map((n) => aTask({ id: anId(n), plannedDate: '2027-01-08', postponedCount: 1 })) as [Task, Task];
    function MoveBoth() {
      const { move } = useTaskActions();
      return <button type="button" onClick={() => void move([first, second], '2027-01-05')}>move</button>;
    }
    const server = fakeApi({ moveTasks: [{ ...first, postponedCount: 0 }, second] });
    renderScreen(<MoveBoth />);
    await userEvent.click(screen.getByText('move'));
    await userEvent.click(await screen.findByText('تراجع'));
    await waitFor(() => expect(server.calls('moveTasks')).toHaveLength(3));
    expect(server.calls('moveTasks').slice(1).map((call) => call.body)).toEqual([
      { taskIds: [second.id], toDate: '2027-01-08', undo: true },
      { taskIds: [first.id], toDate: '2027-01-08' },
    ]);
  });

  it('goes by the day on the screen while an earlier move is under way, and so does the undo', async () => {
    const task = aTask({ plannedDate: '2027-01-05' });
    const answers = [later<Task[]>(), later<Task[]>()] as const;
    let asked = 0;
    function Days() {
      const { move } = useTaskActions();
      return ['2027-01-06', '2027-01-05'].map((day) => <button key={day} type="button" onClick={() => void move([task], day)}>{day}</button>);
    }
    const server = fakeApi({ moveTasks: () => answers[asked++]?.promise ?? [] });
    renderScreen(<Days />);
    await userEvent.click(screen.getByText('2027-01-06'));
    await userEvent.click(screen.getByText('2027-01-05'));
    answers[0].answer([{ ...task, plannedDate: '2027-01-06', postponedCount: 1 }]);
    await screen.findByText('المهمة بقت بكرة');
    answers[1].answer([task]);
    const notice = await screen.findByText('المهمة بقت النهارده');
    await userEvent.click(within(notice.closest('li')!).getByText('تراجع'));
    await waitFor(() => expect(server.calls('moveTasks')).toHaveLength(3));
    // The second move took back the postponement of the first, which the loaded task never knew of.
    expect(server.calls('moveTasks').map((call) => call.body)).toEqual([
      { taskIds: [task.id], toDate: '2027-01-06' },
      { taskIds: [task.id], toDate: '2027-01-05' },
      { taskIds: [task.id], toDate: '2027-01-06' },
    ]);
  });

  it('knows of an earlier move also when the task has become another row', async () => {
    const task = aTask({ plannedDate: '2027-01-05' });
    const answers = [later<Task[]>(), later<Task[]>()] as const;
    let asked = 0;
    function To({ day }: { day: string }) {
      const { move } = useTaskActions();
      return <button type="button" onClick={() => void move([task], day)}>{day}</button>;
    }
    const server = fakeApi({ moveTasks: () => answers[asked++]?.promise ?? [] });
    renderScreen(<><To day="2027-01-06" /><To day="2027-01-05" /></>);
    await userEvent.click(screen.getByText('2027-01-06'));
    await userEvent.click(screen.getByText('2027-01-05'));
    expect(server.calls('moveTasks')).toHaveLength(1);
    answers[0].answer([{ ...task, plannedDate: '2027-01-06', postponedCount: 1 }]);
    await screen.findByText('المهمة بقت بكرة');
    answers[1].answer([task]);
    const notice = await screen.findByText('المهمة بقت النهارده');
    await userEvent.click(within(notice.closest('li')!).getByText('تراجع'));
    await waitFor(() => expect(server.calls('moveTasks')).toHaveLength(3));
    expect(server.calls('moveTasks')[2]?.body).toEqual({ taskIds: [task.id], toDate: '2027-01-06' });
  });

  it('does not take back a move that went with an earlier undo', async () => {
    const task = aTask({ plannedDate: '2027-01-03' });
    let now = task;
    function Days() {
      const { move } = useTaskActions();
      return ['2027-01-05', '2027-01-06'].map((day) => <button key={day} type="button" onClick={() => void move([now], day)}>{day}</button>);
    }
    const server = fakeApi({ moveTasks: ({ body }) => [(now = { ...now, plannedDate: body.toDate })] });
    renderScreen(<Days />);
    await userEvent.click(screen.getByText('2027-01-05'));
    const first = await screen.findByText('المهمة بقت النهارده');
    await userEvent.click(screen.getByText('2027-01-06'));
    const second = await screen.findByText('المهمة بقت بكرة');
    await userEvent.click(within(first.closest('li')!).getByText('تراجع'));
    await waitFor(() => expect(server.calls('moveTasks')).toHaveLength(3));
    await userEvent.click(within(second.closest('li')!).getByText('تراجع'));
    expect(second).not.toBeInTheDocument();
    expect(server.calls('moveTasks')).toHaveLength(3);
    expect(now.plannedDate).toBe('2027-01-03');
  });

  it('offers in the menu what fits the day on the screen', async () => {
    const task = aTask({ plannedDate: '2027-01-05' });
    const answer = later<Task[]>();
    fakeApi({ listTasks: [task], moveTasks: () => answer.promise });
    renderScreen(<Tasks />);
    await openMenu();
    await choose('بكرة');
    await openMenu();
    expect(await screen.findByRole('menuitem', { name: 'النهارده' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'بكرة' })).not.toBeInTheDocument();
    answer.answer([task]);
    await screen.findByText('المهمة بقت بكرة');
  });

  it('means the new tomorrow on a screen that was left open overnight', async () => {
    const task = aTask();
    const server = fakeApi({ listTasks: [task], moveTasks: [task] });
    renderScreen(<Tasks />);
    await check();
    vi.setSystemTime('2027-01-06T05:00:00Z');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await openMenu();
    await choose('بكرة');
    await waitFor(() => expect(server.calls('moveTasks')[0]?.body).toEqual({ taskIds: [task.id], toDate: '2027-01-07' }));
    expect(await screen.findByText('المهمة بقت بكرة')).toBeInTheDocument();
  });

  it('splits more tasks than one request may carry', async () => {
    const tasks = Array.from({ length: 450 }, (_, i) => aTask({ id: anId(i + 1), plannedDate: '2027-01-01' }));
    function MoveAll() {
      const { move } = useTaskActions();
      return <button type="button" onClick={() => void move(tasks, null)}>move all</button>;
    }
    const server = fakeApi({ moveTasks: [] });
    renderScreen(<MoveAll />);
    await userEvent.click(screen.getByText('move all'));
    expect(await screen.findByText('450 مهمة بقوا من غير يوم')).toBeInTheDocument();
    expect(server.calls('moveTasks').map((call) => (call.body as { taskIds: string[] }).taskIds.length)).toEqual([200, 200, 50]);
  });

  it('shows a moved task on its new day before the server answers', async () => {
    const task = aTask({ plannedDate: '2027-01-05' });
    const answer = later<Task[]>();
    function Days() {
      const { move } = useTaskActions();
      const [shown] = useShownTasks([task]);
      return <button type="button" onClick={() => void move([task], '2027-01-07')}>{shown?.plannedDate}</button>;
    }
    fakeApi({ moveTasks: () => answer.promise });
    renderScreen(<Days />);
    await userEvent.click(screen.getByText('2027-01-05'));
    expect(screen.getByText('2027-01-07')).toBeInTheDocument();
    answer.answer([]);
    expect(await screen.findByText('2027-01-05')).toBeInTheDocument();
  });

  it('picks any later day in a dialog, refuses a past one, and gives the focus back to the menu', async () => {
    const task = aTask({ plannedDate: '2027-01-02' });
    const server = fakeApi({ listTasks: [task], moveTasks: [task] });
    renderScreen(<Tasks />);
    await openMenu();
    await choose('اختار يوم');
    const dialog = await screen.findByRole('dialog', { name: 'اختار يوم' });
    const field = within(dialog).getByLabelText('اليوم');
    expect(field).toHaveValue('2027-01-05');
    await userEvent.clear(field);
    await userEvent.type(field, '2027-01-04');
    await userEvent.click(within(dialog).getByRole('button', { name: 'اختار يوم' }));
    expect(field).toBeInvalid();
    expect(server.calls('moveTasks')).toHaveLength(0);
    await userEvent.clear(field);
    await userEvent.type(field, '2027-02-01');
    await userEvent.click(within(dialog).getByRole('button', { name: 'اختار يوم' }));
    expect(await screen.findByText('المهمة بقت الاثنين 1 فبراير')).toBeInTheDocument();
    expect(server.calls('moveTasks')[0]?.body).toEqual({ taskIds: [task.id], toDate: '2027-02-01' });
    expect(screen.getByRole('button', { name: /^خيارات/ })).toHaveFocus();
  });
});

describe('deleting a task', () => {
  it('asks first, says that its time goes with it, and stays open to retry after a failure', async () => {
    const task = aTask({ status: 'started', trackedSeconds: 600 });
    const server = fakeApi({ listTasks: [task], deleteTask: refuse('INTERNAL') });
    renderScreen(<Tasks />);
    await openMenu();
    await choose('امسح');
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleDescription(/الوقت المسجّل/);
    expect(server.calls('deleteTask')).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole('button', { name: 'امسح' }));
    expect(await screen.findByText(/حصلت مشكلة في السيرفر/)).toBeInTheDocument();
    server.answers.deleteTask = () => { server.answers.listTasks = []; };
    const retry = within(dialog).getByRole('button', { name: 'امسح' });
    await waitFor(() => expect(retry).not.toHaveAttribute('aria-busy'));
    await userEvent.click(retry);
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(server.calls('deleteTask').map((call) => call.params)).toEqual([{ id: task.id }, { id: task.id }]);
  });

  it('leaves no moves in the menu of a finished task', async () => {
    fakeApi({ listTasks: [aTask({ status: 'done', completedAt: NOW.toISOString() })] });
    renderScreen(<Tasks />);
    await openMenu();
    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual(['افتح', 'امسح']);
  });
});

describe('a task row', () => {
  const details = async (task: Partial<Task>, row = {}) => {
    fakeApi({ listTasks: [aTask(task)] });
    renderScreen(<Tasks {...row} />);
    return (await screen.findByRole('list', { name: 'tasks' })).textContent;
  };

  it('links to the task and to its project', async () => {
    await details({});
    expect(screen.getByRole('link', { name: 'ادفع فاتورة النت' })).toHaveAttribute('href', `/tasks/${anId(1)}`);
    expect(screen.getByRole('link', { name: 'متفرقات' })).toHaveAttribute('href', `/projects/${anId(900)}`);
  });

  it('shows time only when there is some', async () => {
    // Only the title, the priority, the way to add a label, and the main button.
    expect(await details({}, { showProject: false })).toBe('ادفع فاتورة النتعاديةعلامةابدأ');
  });
  it('compares worked time with the estimate', async () => {
    expect(await details({ status: 'started', trackedSeconds: 2400, plannedMinutes: 90 })).toContain('40 د من 1 س 30 د');
  });
  it('does not call half a minute zero', async () => {
    expect(await details({ status: 'started', trackedSeconds: 30 })).toContain('اشتغلت أقل من دقيقة');
  });

  it('is late from the day after its day, by the time zone of the person', async () => {
    // Already 5 January in Cairo, still 4 January in UTC.
    vi.setSystemTime('2027-01-04T22:30:00Z');
    expect(await details({ plannedDate: '2027-01-04', postponedCount: 2 })).toMatch(/متأخرة من امبارح.*اتأجلت مرتين/);
  });
  it('is not late on its day, nor once finished', async () => {
    fakeApi({ listTasks: [aTask({ plannedDate: '2027-01-05' }), aTask({ id: anId(2), plannedDate: '2027-01-01', status: 'done' })] });
    renderScreen(<Tasks showDay />);
    const list = await screen.findByRole('list', { name: 'tasks' });
    expect(list).not.toHaveTextContent('متأخرة');
    expect(list).toHaveTextContent('النهارده');
  });
});

describe('the priority', () => {
  it('is on the row, and changes from its list before the server answers', async () => {
    const answer = later<Task>();
    const server = fakeApi({ listTasks: [aTask()], updateTask: () => answer.promise });
    renderScreen(<Tasks />);
    await userEvent.click(await screen.findByRole('button', { name: /^أولوية «ادفع فاتورة النت»: عادية/ }));
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'مهمة جدًا' }));
    expect(await screen.findByRole('button', { name: /: مهمة جدًا/ })).toBeInTheDocument();
    expect(server.calls('updateTask')[0]).toMatchObject({ params: { id: anId(1) }, body: { priority: 'high' } });
    server.answers.listTasks = [aTask({ priority: 'high' })];
    answer.answer(aTask({ priority: 'high' }));
  });
});

describe('repeating', () => {
  const rule = { every: 'week', weekdays: [0, 2] } as const;
  const repeating = aTask({ plannedDate: '2027-01-05', repeat: { ...rule, weekdays: [...rule.weekdays] } });

  it('asks for the days, starting from the day of the task, and says when it comes next', async () => {
    const server = fakeApi({ listTasks: [aTask({ plannedDate: '2027-01-05' })], updateTask: { ...repeating, plannedDate: '2027-01-05' } });
    renderScreen(<Tasks />);
    await openMenu();
    await choose('كرّرها');
    const dialog = await screen.findByRole('dialog');
    const day = (name: string) => within(dialog).getByRole('button', { name });
    expect(day('الثلاثاء')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(day('الثلاثاء'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'احفظ' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('اختار يوم واحد على الأقل');
    await userEvent.click(day('الثلاثاء'));
    await userEvent.click(day('الأحد'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'احفظ' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.calls('updateTask').map((call) => call.body)).toEqual([{ repeat: { every: 'week', weekdays: [2, 0] } }]);
    expect(await screen.findByText(/كل أسبوع: الأحد، الثلاثاء. ميعادها الجاي: النهارده/)).toBeInTheDocument();
  });

  it('takes a day of the month in Arabic digits, and no other text', async () => {
    const server = fakeApi({ listTasks: [aTask()], updateTask: aTask({ repeat: { every: 'month', day: 25 } }) });
    renderScreen(<Tasks />);
    await openMenu();
    await choose('كرّرها');
    await userEvent.selectOptions(await screen.findByLabelText('التكرار'), 'كل شهر');
    const field = screen.getByLabelText('يوم كام في الشهر');
    for (const [written, sent] of [['32', 0], ['', 0], ['٢٥', 1]] as const) {
      await userEvent.clear(field);
      if (written) await userEvent.type(field, written);
      await userEvent.click(screen.getByRole('button', { name: 'احفظ' }));
      await waitFor(() => expect(server.calls('updateTask')).toHaveLength(sent));
    }
    expect(server.calls('updateTask')[0]?.body).toEqual({ repeat: { every: 'month', day: 25 } });
  });

  it('can leave this time out, with an undo', async () => {
    const server = fakeApi({ listTasks: [repeating], skipTask: { ...repeating, plannedDate: '2027-01-10' }, moveTasks: [repeating] });
    renderScreen(<Tasks />);
    expect(await screen.findByText('كل أسبوع: الأحد، الثلاثاء')).toBeInTheDocument();
    await openMenu();
    await choose('عدّيها المرة دي');
    await userEvent.click(await screen.findByRole('button', { name: 'تراجع' }));
    await waitFor(() => expect(server.calls('moveTasks')[0]?.body).toEqual({ taskIds: [anId(1)], toDate: '2027-01-05', undo: true }));
  });

  it('is not offered for a lesson of a course, and deleting says that it ends', async () => {
    const lesson = aTask({ id: anId(2), title: 'الدرس 1', project: { ...aTask().project, kind: 'course' } });
    fakeApi({ listTasks: [lesson, repeating] });
    renderScreen(<Tasks />);
    await userEvent.click(await screen.findByRole('button', { name: 'خيارات «الدرس 1»' }));
    expect(screen.queryByRole('menuitem', { name: 'كرّرها' })).not.toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'خيارات «ادفع فاتورة النت»' }));
    await choose('امسح');
    expect(await screen.findByText(/التكرار هيقف معاها/)).toBeInTheDocument();
  });
});

describe('the time a day needs', () => {
  const shown = (minutes: (number | null)[], dayMinutes: number | null = 300, worked = 0) => {
    const tasks = minutes.map((plannedMinutes) => ({ plannedMinutes }));
    return renderScreen(<DayLoad tasks={tasks} workedSeconds={worked} />, { user: aUser({ dayMinutes }) }).container.textContent;
  };

  it('is compared with what fits, counting what was already worked', () => {
    expect(shown([180, 120])).toBe('محتاج 5 س');
    expect(shown([300, 240])).toBe('محتاج 9 سأكتر من وقتك بـ 4 س');
    expect(shown([240], 300, 7200)).toContain('أكتر من وقتك بـ 1 س');
    expect(shown([600], null)).toBe('محتاج 10 س');
  });

  it('says how many tasks it could not count, and nothing without estimates', () => {
    expect(shown([60, null, null])).toBe('محتاج 1 سومهمتين من غير وقت متوقع');
    expect(shown([null])).toBe('');
  });

  it('is only what is left of a task that was worked on', () => {
    const task = aTask({ plannedMinutes: 90, trackedSeconds: 1800, runningSince: '2027-01-05T09:30:00Z' });
    expect(renderScreen(<DayLoad tasks={[task]} />).container).toHaveTextContent('محتاج 30 د');
  });
});

describe('the live timer', () => {
  it('ticks every second without rendering its parent again', () => {
    vi.useFakeTimers({ now: NOW });
    const parent = vi.fn();
    const task = { trackedSeconds: 3595, runningSince: '2027-01-05T09:59:58.400Z' };
    function Parent() {
      parent();
      return <LiveTimer task={task} />;
    }
    render(<Parent />);
    const timer = screen.getByRole('timer');
    expect(timer).toHaveTextContent('59:56');
    act(() => vi.advanceTimersByTime(400));
    expect(timer).toHaveTextContent('59:57');
    act(() => vi.advanceTimersByTime(3000));
    expect(timer).toHaveTextContent('1:00:00');
    expect(parent).toHaveBeenCalledTimes(1);
    expect(timer).toHaveAttribute('dir', 'ltr');
    expect(timer).not.toHaveAttribute('aria-live');
  });

  it('never goes below zero, and stands still while paused', () => {
    vi.useFakeTimers({ now: NOW });
    const { rerender } = render(<LiveTimer task={{ trackedSeconds: 0, runningSince: '2027-01-05T10:00:09Z' }} />);
    expect(screen.getByRole('timer')).toHaveTextContent('0:00');
    rerender(<LiveTimer task={{ trackedSeconds: 61, runningSince: null }} />);
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.getByRole('timer')).toHaveTextContent('1:01');
  });
});

describe('the one-line add', () => {
  const field = () => screen.getByRole('textbox', { name: 'مهمة جديدة' });

  it('needs a title and Enter, plans for today, and is ready for the next one', async () => {
    const server = fakeApi({ createTask: ({ body }) => aTask({ title: body.title }) });
    renderScreen(<AddTaskLine />);
    await userEvent.type(field(), '  اشتري لبن {Enter}   {Enter}رياضة{Enter}');
    expect(field()).toHaveValue('');
    expect(field()).toHaveFocus();
    await waitFor(() => expect(server.calls('createTask')).toHaveLength(2));
    expect(server.calls('createTask').map((call) => call.body)).toEqual([
      { title: 'اشتري لبن', plannedDate: '2027-01-05' },
      { title: 'رياضة', plannedDate: '2027-01-05' },
    ]);
    expect(await screen.findByText('اتضافت «رياضة»')).toBeInTheDocument();
  });

  it('takes a priority and an estimate for the next task only', async () => {
    const server = fakeApi({ createTask: ({ body }) => aTask({ title: body.title }) });
    renderScreen(<AddTaskLine />);
    await userEvent.type(field(), 'التقرير');
    await userEvent.click(screen.getByRole('button', { name: 'الأولوية:عادية' }));
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'مهمة جدًا' }));
    await userEvent.click(screen.getByRole('button', { name: 'الوقت المتوقع' }));
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: '1 س 30 د' }));
    await userEvent.type(field(), '{Enter}تاني{Enter}');
    await waitFor(() => expect(server.calls('createTask')).toHaveLength(2));
    expect(server.calls('createTask').map((call) => call.body)).toEqual([
      { title: 'التقرير', plannedDate: '2027-01-05', priority: 'high', plannedMinutes: 90 },
      { title: 'تاني', plannedDate: '2027-01-05' },
    ]);
  });

  it('gives the title back when it could not be added', async () => {
    fakeApi({ createTask: refuse('OFFLINE') });
    renderScreen(<AddTaskLine />);
    await userEvent.type(field(), 'اشتري لبن{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(/اشتري لبن.*ما اتضافتش.*اتأكد من النت/);
    expect(field()).toHaveValue('اشتري لبن');
  });

  it('does not write over the next title when an earlier one fails', async () => {
    const answer = later<ReturnType<typeof refuse>>();
    fakeApi({ createTask: () => answer.promise });
    renderScreen(<AddTaskLine />);
    await userEvent.type(field(), 'الأولى{Enter}التانية');
    answer.answer(refuse('INTERNAL'));
    expect(await screen.findByRole('alert')).toHaveTextContent('الأولى');
    expect(field()).toHaveValue('التانية');
  });

  it('keeps a refused task until it is sent again or dismissed, whatever happens to the next ones', async () => {
    const answer = later<ReturnType<typeof refuse>>();
    const server = fakeApi({ createTask: () => answer.promise });
    renderScreen(<AddTaskLine />);
    await userEvent.type(field(), 'الأولى{Enter}التانية');
    answer.answer(refuse('OFFLINE'));
    await screen.findByRole('alert');
    server.answers.createTask = ({ body }) => aTask({ title: body.title });
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByText('اتضافت «التانية»')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('الأولى');

    server.answers.createTask = refuse('INTERNAL');
    await userEvent.type(field(), 'التالتة{Enter}');
    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
    const [first, third] = screen.getAllByRole('alert');
    await userEvent.click(within(third!).getByRole('button', { name: 'اقفل' }));
    expect(screen.getAllByRole('alert')).toEqual([first]);

    server.answers.createTask = ({ body }) => aTask({ title: body.title });
    await userEvent.click(within(first!).getByRole('button', { name: 'جرّب تاني' }));
    expect(await screen.findByText('اتضافت «الأولى»')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(server.calls('createTask').at(-1)?.body).toEqual({ title: 'الأولى', plannedDate: '2027-01-05' });
  });

  it('sends a title that came back once, from the field or from its message', async () => {
    const server = fakeApi({ createTask: refuse('OFFLINE') });
    renderScreen(<AddTaskLine />);
    await userEvent.type(field(), 'رياضة{Enter}');
    await screen.findByRole('alert');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(server.calls('createTask')).toHaveLength(2));
    expect(await screen.findAllByRole('alert')).toHaveLength(1);
    server.answers.createTask = aTask({ title: 'رياضة' });
    await userEvent.click(screen.getByRole('button', { name: 'جرّب تاني' }));
    expect(field()).toHaveValue('');
    expect(field()).toHaveFocus();
    expect(await screen.findByText('اتضافت «رياضة»')).toBeInTheDocument();
  });

  it('takes a title that came back and was changed as the same task, but not one written after emptying the field', async () => {
    const server = fakeApi({ createTask: refuse('OFFLINE') });
    renderScreen(<AddTaskLine />);
    await userEvent.type(field(), 'رياضة{Enter}');
    await screen.findByRole('alert');
    server.answers.createTask = ({ body }) => aTask({ title: body.title });
    await userEvent.type(field(), ' الصبح{Enter}');
    expect(await screen.findByText('اتضافت «رياضة الصبح»')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    server.answers.createTask = refuse('OFFLINE');
    await userEvent.type(field(), 'قراية{Enter}');
    await screen.findByRole('alert');
    server.answers.createTask = ({ body }) => aTask({ title: body.title });
    await userEvent.clear(field());
    await userEvent.type(field(), 'لبن{Enter}');
    expect(await screen.findByText('اتضافت «لبن»')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('قراية');
  });

  it('says in a notice that a task was refused after the person left the screen', async () => {
    const answer = later<ReturnType<typeof refuse>>();
    fakeApi({ createTask: () => answer.promise });
    const { router } = renderScreen(<AddTaskLine />);
    await userEvent.type(field(), 'رياضة{Enter}');
    await act(() => router.navigate('/elsewhere'));
    answer.answer(refuse('OFFLINE'));
    expect(await screen.findByText(/رياضة.*ما اتضافتش.*اتأكد من النت/)).toBeInTheDocument();
  });

  it('shows where a task went when that is not here', async () => {
    fakeApi({ createTask: ({ body }) => aTask({ title: body.title, plannedDate: body.plannedDate }) });
    renderScreen(<AddTaskLine />);
    await userEvent.type(field(), 'هنا{Enter}');
    expect(await screen.findByText('اتضافت «هنا»')).toHaveClass('sr-only');
    const pick = async (name: string) => {
      await userEvent.click(screen.getByRole('button', { name: /^اليوم/ }));
      await userEvent.click(await screen.findByRole('menuitemcheckbox', { name }));
    };
    await pick('بكرة');
    await userEvent.keyboard('رياضة{Enter}');
    const status = await screen.findByText('اتضافت «\u2068رياضة\u2069» على بكرة');
    expect(status).not.toHaveClass('sr-only');
    await pick('من غير يوم');
    await userEvent.keyboard('قراية{Enter}');
    expect(await screen.findByText('اتضافت «\u2068قراية\u2069» من غير يوم')).toBe(status);
  });

  it('takes a day and a project, keeps them for the next task, and returns to the field after picking', async () => {
    const course = { id: anId(7), name: 'React', color: 'violet' as const };
    const project = {
      ...course, kind: 'course' as const, isInbox: false, area: { id: anId(8), name: 'تعلّم', color: 'violet' as const },
      status: 'active' as const, note: null, url: null, startDate: null, dueDate: null, completedAt: null,
      createdAt: NOW.toISOString(), totalTasks: 0, doneTasks: 0, trackedSeconds: 0, lastActivityDate: null, labels: [],
    };
    const server = fakeApi({ createTask: aTask(), listProjects: [project] });
    renderScreen(<AddTaskLine day={null} />);
    expect(server.calls('listProjects')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'المشروع' }));
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'React' }));
    expect(server.calls('listProjects')[0]?.query).toEqual({ status: 'active' });
    expect(field()).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: /^اليوم:\s?من غير يوم$/ }));
    expect(await screen.findByRole('menuitemcheckbox', { name: 'من غير يوم' })).toBeChecked();
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'بكرة' }));
    await userEvent.keyboard('درس{Enter}تمرين{Enter}');
    await waitFor(() => expect(server.calls('createTask')).toHaveLength(2));
    const placed = { plannedDate: '2027-01-06', projectId: course.id };
    expect(server.calls('createTask').map((call) => call.body)).toEqual([{ title: 'درس', ...placed }, { title: 'تمرين', ...placed }]);
  });

  it('names the other project that a task went to from the page of one', async () => {
    const other = { ...aTask().project, id: anId(8), name: 'البيت' };
    fakeApi({
      createTask: ({ body }) => aTask({ title: body.title, project: other }),
      listProjects: [{
        ...other, area: { id: anId(9), name: 'شخصي', color: 'slate' }, status: 'active', note: null, url: null, startDate: null, dueDate: null,
        completedAt: null, createdAt: NOW.toISOString(), totalTasks: 0, doneTasks: 0, trackedSeconds: 0, lastActivityDate: null, labels: [],
      }],
    });
    renderScreen(<AddTaskLine day={null} project={{ id: anId(7), name: 'React', color: 'violet' }} />);
    await userEvent.click(screen.getByRole('button', { name: /React$/ }));
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'البيت' }));
    await userEvent.keyboard('غسيل{Enter}');
    expect(await screen.findByText('اتضافت «\u2068غسيل\u2069» في «\u2068البيت\u2069»')).not.toHaveClass('sr-only');
  });

  it('goes back to the default day when the screen moves to another day', async () => {
    fakeApi({});
    const { router } = renderScreen(<DayScreen />, { path: '/2027-01-10', route: '/:day' });
    await userEvent.click(screen.getByRole('button', { name: /^اليوم/ }));
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'من غير يوم' }));
    expect(screen.getByRole('button', { name: /^اليوم/ })).toHaveTextContent('من غير يوم');
    await act(() => router.navigate('/2027-01-11'));
    expect(screen.getByRole('button', { name: /^اليوم/ })).toHaveTextContent('الاثنين 11 يناير');
  });
});

function DayScreen() {
  return <AddTaskLine day={useParams().day} />;
}
