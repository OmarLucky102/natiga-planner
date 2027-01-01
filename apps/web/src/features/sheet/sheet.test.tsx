import { addDays, dateRange, type Task, type Week, type WeekGoal, type WeekSheet } from '@life/contract';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aTask, anId, fakeApi, hear, refuse, renderScreen } from '@/app/testing';
import { gradeOf, isGraded, percentOf } from './scores';
import { tornShape } from './Scrap';
import SheetPage from './SheetPage';

/** Tuesday, in the week of 2 to 8 January. */
beforeEach(() => { vi.useFakeTimers({ now: new Date('2027-01-05T10:00:00Z'), toFake: ['Date'] }); });
const START = '2027-01-02';
const TODAY = '2027-01-05';
const dates = (start = START) => dateRange(start, addDays(start, 6));

function aWeek(tasks: Record<string, Task[]> = {}, start = START): Week {
  const days = dates(start).map((date) => ({
    date, state: 'open' as const, trackedSeconds: 0, doneCount: 0, plannedCount: 0, tasks: tasks[date] ?? [], expected: [],
  }));
  return { start, end: addDays(start, 6), today: TODAY, days, totals: { trackedSeconds: 0, planned: 0, done: 0 } };
}
function aSheet({ day = {}, ...parts }: Partial<WeekSheet> & { day?: Record<string, Partial<WeekSheet['days'][number]>> } = {}, start = START): WeekSheet {
  return {
    start,
    days: dates(start).map((date) => ({ date, score: null, water: 0, note: null, ...day[date] })),
    goals: [], gratitude: null, good: null, bad: null, lessons: null, before: { lessons: null, goals: 0 },
    ...parts,
  };
}
const aGoal = (parts: Partial<WeekGoal> = {}): WeekGoal => ({ id: anId(1), kind: 'challenge', title: 'قراية', target: 3, done: 0, atMost: false, ...parts });
const open = (path = '/week/sheet') => renderScreen(<SheetPage />, { path, route: '/week/:date?/sheet' });
const card = (day: RegExp) => screen.findByRole('region', { name: day });

describe('the grade', () => {
  const score = (done: number, planned: number, extra = 0) => ({ done, planned, extra });
  it('goes by the share that was finished, and extra tasks make up for missed ones', () => {
    expect([score(2, 2), score(8, 9), score(5, 7), score(3, 6), score(1, 4)].map((each) => gradeOf(each).letter)).toEqual(['A+', 'A', 'B', 'C', 'D']);
    expect(percentOf(score(1, 3, 1))).toBeCloseTo(66.7, 1);
    expect(percentOf(score(3, 3, 5))).toBe(100);
    expect(percentOf(score(0, 0, 1))).toBe(100);
  });
  it('waits for the end of the day, or for its last task', () => {
    expect(isGraded(score(1, 3), TODAY, TODAY)).toBe(false);
    expect(isGraded(score(3, 3), TODAY, TODAY)).toBe(true);
    expect(isGraded(score(1, 3), '2027-01-04', TODAY)).toBe(true);
  });
});

it('puts appointments apart by their time, and adds up the days', async () => {
  fakeApi({
    week: aWeek({ [TODAY]: [
      aTask({ id: anId(1), title: 'مذاكرة', plannedDate: TODAY }),
      aTask({ id: anId(2), title: 'دكتور', plannedDate: TODAY, plannedTime: '18:00' }),
      aTask({ id: anId(3), title: 'اجتماع', plannedDate: TODAY, plannedTime: '09:30' }),
    ] }),
    weekSheet: aSheet({ day: { '2027-01-04': { score: { planned: 4, done: 3, extra: 0 } }, [TODAY]: { score: { planned: 4, done: 1, extra: 0 }, water: 2 } } }),
  });
  open();
  const today = await card(/الثلاثاء/);
  expect(today).toHaveAttribute('aria-current', 'date');
  const lines = (name: RegExp) => within(within(today).getByRole('list', { name })).getAllByRole('link').filter((link) => link.getAttribute('href')?.startsWith('/tasks/')).map((link) => link.textContent);
  expect(lines(/لازم يتعمل/)).toEqual(['مذاكرة']);
  expect(lines(/مواعيد/)).toEqual(['اجتماع', 'دكتور']);
  expect(within(today).queryByText('B')).toBeNull();
  expect(within(await card(/الاثنين/)).getByText('B')).toBeInTheDocument();
  const result = screen.getByRole('region', { name: 'لحد دلوقتي' });
  expect(result).toHaveTextContent('50%');
  expect(result).toHaveTextContent('خلصت 4 من 8');
});

it('fills the water up to the drop that is pressed, at once, and empties the last one', async () => {
  const { calls, answers } = fakeApi({ week: aWeek(), weekSheet: aSheet({ day: { [TODAY]: { water: 1 } } }), saveDayPage: undefined });
  open();
  const water = within(within(await card(/الثلاثاء/)).getByRole('group', { name: /^المية/ }));
  const full = () => water.getAllByRole('button', { pressed: true }).length;
  answers.weekSheet = aSheet({ day: { [TODAY]: { water: 4 } } });
  await userEvent.click(water.getAllByRole('button')[3]!);
  expect(full()).toBe(4);
  await waitFor(() => expect(calls('saveDayPage')[0]).toMatchObject({ params: { date: TODAY }, body: { water: 4 } }));
  answers.weekSheet = aSheet({ day: { [TODAY]: { water: 3 } } });
  await userEvent.click(water.getAllByRole('button')[3]!);
  await waitFor(() => expect(calls('saveDayPage')[1]?.body).toEqual({ water: 3 }));
  expect(full()).toBe(3);

  answers.saveDayPage = refuse('OFFLINE');
  await userEvent.click(water.getAllByRole('button')[7]!);
  await screen.findByText(/مش عارفين نوصل للسيرفر/);
  await waitFor(() => expect(full()).toBe(3));
  expect(within(await card(/الأربعاء/)).getByRole('group', { name: /^المية/ }).querySelector('button')).toBeDisabled();
});

it('writes a task on a day with Enter, and asks for the time of an appointment', async () => {
  const { calls } = fakeApi({ week: aWeek(), weekSheet: aSheet(), createTask: aTask() });
  open();
  const day = within(await card(/الخميس/));
  await userEvent.type(day.getByRole('textbox', { name: /^ضيف مهمة/ }), 'مذاكرة{Enter}');
  await waitFor(() => expect(calls('createTask')[0]?.body).toEqual({ title: 'مذاكرة', plannedDate: '2027-01-07' }));

  const title = day.getByRole('textbox', { name: /^ضيف ميعاد/ });
  await userEvent.type(title, 'دكتور{Enter}');
  expect(day.getByRole('alert')).toHaveTextContent('اختار الساعة الأول.');
  await userEvent.type(day.getByLabelText(/^الساعة/), '18:30');
  await userEvent.type(title, '{Enter}');
  await waitFor(() => expect(calls('createTask')[1]?.body).toEqual({ title: 'دكتور', plannedDate: '2027-01-07', plannedTime: '18:30' }));
  // The past is only read.
  expect(within(await card(/الأحد/)).queryByRole('textbox', { name: /^ضيف/ })).toBeNull();
});

it('gives back a line that was refused', async () => {
  fakeApi({ week: aWeek(), weekSheet: aSheet(), createTask: refuse('OFFLINE') });
  open();
  const field = within(await card(/الخميس/)).getByRole('textbox', { name: /^ضيف مهمة/ });
  await userEvent.type(field, 'مذاكرة{Enter}');
  await waitFor(() => expect(field).toHaveValue('مذاكرة'));
});

describe('goals', () => {
  it('fills circles, and says when a limit was passed', async () => {
    const reading = aGoal();
    const phone = aGoal({ id: anId(2), title: 'الموبايل', target: 2, done: 2, atMost: true });
    const { calls, answers } = fakeApi({ week: aWeek(), weekSheet: aSheet({ goals: [reading, phone] }), updateWeekGoal: reading });
    open();
    const steps = within(await screen.findByRole('group', { name: /^قراية/ })).getAllByRole('button');
    expect(steps).toHaveLength(3);
    answers.weekSheet = aSheet({ goals: [{ ...reading, done: 3 }, phone] });
    await userEvent.click(steps[2]!);
    expect(screen.getByText('اتحقق')).toBeInTheDocument();
    await waitFor(() => expect(calls('updateWeekGoal')[0]).toMatchObject({ params: { id: reading.id }, body: { done: 3 } }));
    expect(screen.getByText('وصلت للحد')).toBeInTheDocument();
    answers.weekSheet = aSheet({ goals: [{ ...reading, done: 3 }, { ...phone, done: 3 }] });
    await userEvent.click(screen.getByRole('button', { name: 'زيادة عن الحد' }));
    expect(screen.getByText('عدّيت الحد')).toBeInTheDocument();
    await waitFor(() => expect(calls('updateWeekGoal')[1]?.body).toEqual({ done: 3 }));
  });

  it('adds, edits and deletes one', async () => {
    const goal = aGoal();
    const { calls } = fakeApi({ week: aWeek(), weekSheet: aSheet({ goals: [goal] }), createWeekGoal: goal, updateWeekGoal: goal, deleteWeekGoal: undefined });
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'ضيف هدف: تحديات الأسبوع' }));
    const dialog = within(screen.getByRole('dialog'));
    await userEvent.click(dialog.getByRole('button', { name: 'ضيف' }));
    expect(dialog.getByText(/اكتب الهدف/)).toBeInTheDocument();
    await userEvent.type(dialog.getByRole('textbox'), 'الموبايل');
    await userEvent.selectOptions(dialog.getByRole('combobox'), '10');
    await userEvent.click(dialog.getByRole('checkbox'));
    await userEvent.click(dialog.getByRole('button', { name: 'ضيف' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(calls('createWeekGoal')[0]).toMatchObject({ params: { date: START }, body: { kind: 'challenge', title: 'الموبايل', target: 10, atMost: true } });

    await userEvent.click(screen.getByRole('button', { name: 'عدّل «قراية»' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'امسح' }));
    await waitFor(() => expect(calls('deleteWeekGoal')).toHaveLength(1));
  });

  it('offers the goals of last week only while this one has none', async () => {
    const { calls, answers } = fakeApi({ week: aWeek(), weekSheet: aSheet({ before: { lessons: 'أنام بدري', goals: 2 } }), repeatWeekGoals: undefined });
    open();
    expect(await screen.findByText('أنام بدري')).toBeInTheDocument();
    answers.weekSheet = aSheet({ goals: [aGoal()], before: { lessons: null, goals: 2 } });
    await userEvent.click(screen.getByRole('button', { name: 'هات أهداف الأسبوع اللي فات' }));
    await screen.findByRole('group', { name: /^قراية/ });
    expect(calls('repeatWeekGoals')[0]?.params).toEqual({ date: START });
    expect(screen.queryByRole('button', { name: 'هات أهداف الأسبوع اللي فات' })).toBeNull();
  });
});

it('saves the review when the field is left, and says so', async () => {
  const { calls, answers } = fakeApi({ week: aWeek(), weekSheet: aSheet({ good: 'قديم' }), saveWeekSheet: undefined });
  open();
  const good = await screen.findByRole('textbox', { name: 'الحلو' });
  await userEvent.clear(good);
  await userEvent.type(good, 'ذاكرت');
  expect(calls('saveWeekSheet')).toHaveLength(0);
  answers.weekSheet = aSheet({ good: 'ذاكرت' });
  await userEvent.tab();
  await screen.findByText('اتحفظ');
  expect(calls('saveWeekSheet')[0]).toMatchObject({ params: { date: START }, body: { good: 'ذاكرت' } });
});

it('gives a week that is over its result, and leads to the plan of the same week', async () => {
  const start = '2026-12-26';
  fakeApi({
    week: aWeek({}, start),
    weekSheet: aSheet({ day: { [start]: { score: { planned: 6, done: 5, extra: 0 } } }, goals: [aGoal({ done: 1 }), aGoal({ id: anId(2), title: 'الموبايل', atMost: true })] }, start),
  });
  open('/week/2026-12-30/sheet');
  const result = await screen.findByRole('region', { name: 'نتيجة الأسبوع' });
  expect(result).toHaveTextContent('83%');
  expect(result).toHaveTextContent('الأهداف 1 من 2');
  expect(screen.getByText('ما كملش')).toBeInTheDocument();
  expect(screen.getByText('جوه الحد')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'الخطة' })).toHaveAttribute('href', `/week/${start}`);
  expect(screen.getByRole('link', { name: 'الورقة' })).toHaveAttribute('aria-current', 'page');
});

describe('tearing off a copy', () => {
  const task = aTask({ title: 'مذاكرة', plannedDate: '2027-01-06' });

  /** jsdom has no layout: put the days beside each other from right to left, 100 wide, and rows inside their day. */
  function layOut() {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const days = [...document.querySelectorAll('section')].filter((section) => /^(السبت|الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة)/.test(section.textContent));
      const lifted = this.closest<HTMLElement>('[style*="position: fixed"][style*="width"]');
      if (lifted) return new DOMRect(parseFloat(lifted.style.left), parseFloat(lifted.style.top), parseFloat(lifted.style.width), 40);
      const at = days.findIndex((section) => section.contains(this));
      const isDay = days[at] === this;
      return at === -1 ? new DOMRect(-400, 0, 200, 40) : new DOMRect((6 - at) * 100, isDay ? 0 : 60, 100, isDay ? 400 : 40);
    });
  }
  async function press(...keys: string[]) {
    for (const key of keys) {
      await userEvent.keyboard(key);
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    }
  }
  async function pickUp(title = task.title) {
    (await screen.findByRole('button', { name: `انسخ «${title}» ليوم تاني بالأسهم` })).focus();
    await press(' ');
  }
  const link = async (day: RegExp) => within(await card(day)).queryByRole('link', { name: task.title });

  it('puts a copy on the other day, keeps the task, and can be undone', async () => {
    layOut();
    const copied = { ...task, id: anId(2), plannedDate: '2027-01-07' };
    const { calls, answers } = fakeApi({ week: aWeek({ '2027-01-06': [task] }), weekSheet: aSheet(), copyTask: copied, deleteTask: undefined });
    open();
    await pickUp();
    expect(screen.getByText('نسخة', { exact: true })).toBeInTheDocument();
    await press('{ArrowLeft}');
    expect(screen.getByText('نسخة «مذاكرة» على الخميس 7 يناير.')).toBeInTheDocument();
    answers.week = aWeek({ '2027-01-06': [task], '2027-01-07': [copied] });
    await press(' ');
    const undo = await screen.findByRole('button', { name: 'تراجع' });
    expect(calls('copyTask')).toMatchObject([{ params: { id: task.id }, body: { toDate: '2027-01-07' } }]);
    expect(await link(/^الأربعاء/)).toBeInTheDocument();
    expect(await link(/^الخميس/)).toBeInTheDocument();
    answers.week = aWeek({ '2027-01-06': [task] });
    await userEvent.click(undo);
    await waitFor(async () => expect(await link(/^الخميس/)).toBeNull());
    expect(calls('deleteTask')).toMatchObject([{ params: { id: copied.id } }]);
    expect(await link(/^الأربعاء/)).toBeInTheDocument();
  });

  it('copies nothing on the same day, on a past day, or after Escape', async () => {
    layOut();
    const { calls } = fakeApi({ week: aWeek({ '2027-01-06': [task] }), weekSheet: aSheet() });
    open();
    await pickUp();
    await press(' ');
    await pickUp();
    // Back over today and no further.
    await press('{ArrowRight}', '{ArrowRight}', '{ArrowRight}');
    expect(screen.getByText('نسخة «مذاكرة» على النهارده.')).toBeInTheDocument();
    await press('{Escape}');
    expect(screen.getByText('النسخ اتلغى، و«مذاكرة» زي ما هي.')).toBeInTheDocument();
    expect(calls('copyTask')).toHaveLength(0);
  });

  it('says why when the server refuses, and leaves nothing behind', async () => {
    layOut();
    fakeApi({ week: aWeek({ '2027-01-06': [task] }), weekSheet: aSheet(), copyTask: refuse('INTERNAL') });
    open();
    await pickUp();
    await press('{ArrowLeft}', ' ');
    expect(await screen.findByText(/حصلت مشكلة في السيرفر/)).toBeInTheDocument();
    await waitFor(async () => expect(within(await card(/^الخميس/)).queryByText(task.title)).toBeNull());
    expect(await link(/^الأربعاء/)).toBeInTheDocument();
  });

  it('is heard when it is torn off and when it is put down, and not after Escape', async () => {
    layOut();
    const heard = hear();
    fakeApi({ week: aWeek({ '2027-01-06': [task] }), weekSheet: aSheet(), copyTask: { ...task, id: anId(2) } });
    open();
    await pickUp();
    expect(heard).toEqual(['tear']);
    await press('{Escape}');
    expect(heard).toEqual(['tear']);
    await pickUp();
    await press('{ArrowLeft}', ' ');
    expect(heard).toEqual(['tear', 'tear', 'stick']);
    await screen.findByRole('button', { name: 'تراجع' });
  });

  it('tears the same piece the same way, and others differently', () => {
    expect(tornShape('a')).toBe(tornShape('a'));
    expect(tornShape('a')).not.toBe(tornShape('b'));
  });
});

it('turns a page when it goes to another week, but not to the one that is open', async () => {
  const heard = hear();
  fakeApi({ week: ({ params }) => aWeek({}, String(params.date)), weekSheet: ({ params }) => aSheet({}, String(params.date)) });
  open();
  await userEvent.click(await screen.findByRole('link', { name: 'الأسبوع ده' }));
  expect(heard).toEqual([]);
  await userEvent.click(screen.getByRole('link', { name: 'الأسبوع اللي بعده' }));
  expect(heard).toEqual(['flip']);
  await userEvent.click(screen.getByRole('link', { name: 'الأسبوع ده' }));
  expect(heard).toEqual(['flip', 'flip']);
});
