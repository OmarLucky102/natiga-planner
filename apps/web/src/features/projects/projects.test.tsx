import { type Area, dateRange, type Project, type Task, type Year } from '@life/contract';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aTask, anId, fakeApi, refuse, renderScreen } from '@/app/testing';
import ProjectPage from './ProjectPage';
import ProjectsPage from './ProjectsPage';

const NOW = new Date('2027-01-05T10:00:00Z');
beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); });

const learning: Area = { id: anId(803), name: 'تعلّم', color: 'violet', sortOrder: 2, projectCount: 1 };
const work: Area = { id: anId(802), name: 'شغل', color: 'blue', sortOrder: 1, projectCount: 1 };

const aProject = (parts: Partial<Project> = {}): Project => ({
  id: anId(910), name: 'الموقع الجديد', kind: 'project', isInbox: false, color: 'blue', area: work,
  status: 'active', note: null, url: null, startDate: null, dueDate: null, completedAt: null,
  createdAt: '2027-01-01T00:00:00Z', totalTasks: 3, doneTasks: 0, trackedSeconds: 0, lastActivityDate: null, labels: [],
  ...parts,
});
const course = aProject({
  id: anId(911), name: 'كورس SQL', kind: 'course', color: 'violet', area: learning,
  totalTasks: 40, doneTasks: 12, trackedSeconds: 5400, lastActivityDate: '2027-01-04',
});
const inbox = aProject({ id: anId(900), name: 'متفرقات', isInbox: true, color: 'slate' });

const aYear: Year = {
  year: 2027,
  today: '2027-01-05',
  days: dateRange('2027-01-01', '2027-12-31').map((date) => ({
    date, state: date < '2027-01-05' ? 'rest' : date === '2027-01-05' ? 'open' : 'future', trackedSeconds: 0, doneCount: 0, plannedCount: 0,
  })),
  totals: { trackedSeconds: 0, doneCount: 0, activeDays: 0, missedDays: 0, longestStreak: 0, currentStreak: 0 },
};

const openList = (path = '/projects') => renderScreen(<ProjectsPage />, { path, route: '/projects' });
const openPage = (id: string) => renderScreen(<ProjectPage />, { path: `/projects/${id}`, route: '/projects/:id' });
const button = (name: string | RegExp) => screen.findByRole('button', { name });
const press = async (name: string | RegExp) => userEvent.click(await button(name));

describe('the projects screen', () => {
  it('shows how far each one has come, and when it was last worked on', async () => {
    fakeApi({ listProjects: [inbox, course] });
    openList();
    const row = (await screen.findByRole('link', { name: 'كورس SQL' })).closest('li');
    expect(row).toHaveTextContent('12 من 40 درس');
    expect(row).toHaveTextContent('اشتغلت 1 س 30 د');
    expect(row).toHaveTextContent('آخر شغل امبارح');
    expect(row).toHaveTextContent('كورس في \u2068تعلّم\u2069');
  });

  it('filters by kind, in the address', async () => {
    const server = fakeApi({ listProjects: [inbox, aProject(), course] });
    const { router } = openList();
    await press('الكورسات');
    expect(router.state.location.search).toBe('?kind=course');
    expect(screen.getByRole('link', { name: 'كورس SQL' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'الموقع الجديد' })).not.toBeInTheDocument();
    expect(await button('الكورسات')).toHaveAttribute('aria-pressed', 'true');
    expect(server.calls('listProjects')).toHaveLength(1);
  });

  it('folds paused and finished ones away', async () => {
    fakeApi({ listProjects: [aProject({ status: 'paused' }), aProject({ id: anId(912), name: 'العربية', status: 'done' })] });
    openList();
    const paused = (await screen.findByText('متوقفين (1)')).closest('details');
    expect(paused).not.toHaveAttribute('open');
    expect(paused).toContainElement(screen.getByRole('link', { name: 'الموقع الجديد', hidden: true }));
    expect(screen.getByText('خلصوا (1)').closest('details')).not.toHaveAttribute('open');
    expect(screen.getByText(/^مفيش حاجة شغّالة دلوقتي/)).toBeInTheDocument();
  });

  it('says what to do when there is nothing but the inbox', async () => {
    fakeApi({ listProjects: [inbox] });
    openList();
    expect(await screen.findByText(/^لسه مفيش مشاريع ولا كورسات/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'متفرقات' })).toBeInTheDocument();
  });

  it('says what went wrong and tries again', async () => {
    const server = fakeApi({ listProjects: refuse('INTERNAL') });
    openList();
    expect(await screen.findByRole('alert')).toHaveTextContent('حصلت مشكلة في السيرفر');
    server.answers.listProjects = [course];
    await press('جرّب تاني');
    expect(await screen.findByRole('link', { name: 'كورس SQL' })).toBeInTheDocument();
  });
});

describe('adding a project or course', () => {
  const start = async (path?: string) => {
    const view = openList(path);
    await press('مشروع أو كورس جديد');
    return view;
  };

  it('needs only a name, and opens the new project', async () => {
    const server = fakeApi({ listProjects: [inbox], listAreas: [work, learning], createProject: aProject() });
    const { router } = await start();
    expect(screen.queryByRole('textbox', { name: 'عدد الدروس' })).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'الاسم' }), 'الموقع الجديد{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/projects/${anId(910)}`));
    expect(server.calls('createProject')[0]?.body).toMatchObject({ name: 'الموقع الجديد', kind: 'project', areaId: work.id, dueDate: null });
    expect(server.calls('createProject')[0]?.body).not.toHaveProperty('lessonCount');
  });

  it('takes the number of lessons of a course, from 1 to 300', async () => {
    const server = fakeApi({ listProjects: [inbox], listAreas: [learning], createProject: course });
    const { router } = await start('/projects?kind=course');
    expect(screen.getByRole('radio', { name: 'كورس' })).toBeChecked();
    await userEvent.type(screen.getByRole('textbox', { name: 'الاسم' }), 'كورس SQL');
    const count = screen.getByRole('textbox', { name: 'عدد الدروس' });
    await userEvent.type(count, '301{Enter}');
    expect(count).toHaveAccessibleDescription(/اكتب رقم من 1 لـ 300/);
    expect(count).toHaveFocus();
    await userEvent.clear(count);
    await userEvent.type(count, '٤٠{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/projects/${course.id}`));
    expect(server.calls('createProject')).toHaveLength(1);
    expect(server.calls('createProject')[0]?.body).toMatchObject({ kind: 'course', lessonCount: 40 });
  });

  it('forgets the lessons when it turns out to be a project', async () => {
    const server = fakeApi({ listProjects: [inbox], listAreas: [work], createProject: aProject() });
    await start('/projects?kind=course');
    await userEvent.type(screen.getByRole('textbox', { name: 'عدد الدروس' }), '40');
    await userEvent.click(screen.getByRole('radio', { name: 'مشروع' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'الاسم' }), 'الموقع{Enter}');
    await waitFor(() => expect(server.calls('createProject')).toHaveLength(1));
    expect(server.calls('createProject')[0]?.body).not.toHaveProperty('lessonCount');
  });

  it('opens the folded details when something in them is wrong, and goes there', async () => {
    const server = fakeApi({ listProjects: [inbox], listAreas: [work] });
    await start();
    const more = screen.getByText('تفاصيل أكتر').closest('details');
    expect(more).not.toHaveAttribute('open');
    await userEvent.type(screen.getByRole('textbox', { name: 'الاسم' }), 'الموقع');
    fireEvent.change(screen.getByLabelText('بيبدأ يوم'), { target: { value: '2027-03-01' } });
    fireEvent.change(screen.getByLabelText('لازم يخلص يوم'), { target: { value: '2027-02-01' } });
    await press('ضيف المشروع');
    expect(more).toHaveAttribute('open');
    expect(screen.getByLabelText('لازم يخلص يوم')).toHaveAccessibleDescription(/مايكونش قبل البداية/);
    expect(screen.getByLabelText('لازم يخلص يوم')).toHaveFocus();
    expect(server.calls('createProject')).toHaveLength(0);
  });

  it('keeps what was written when the server cannot be reached', async () => {
    fakeApi({ listProjects: [inbox], listAreas: [work], createProject: refuse('OFFLINE') });
    await start();
    await userEvent.type(screen.getByRole('textbox', { name: 'الاسم' }), 'الموقع{Enter}');
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('مش عارفين نوصل للسيرفر');
    expect(within(dialog).getByRole('textbox', { name: 'الاسم' })).toHaveValue('الموقع');
  });
});

describe('the page of a project', () => {
  const site = aProject({ note: 'ابعت التصميم الأول', url: 'https://example.com/site', dueDate: '2027-01-03' });
  const page = (project: Project, open: Task[] = [], more = {}) => {
    const server = fakeApi({
      getProject: project, year: aYear,
      listTasks: ({ query }) => (query?.state === 'open' ? open : [aTask({ id: anId(50), title: 'رسم الصفحات', status: 'done', completedAt: '2027-01-02T09:00:00Z' })]),
      ...more,
    });
    return { server, ...openPage(project.id) };
  };

  it('shows its facts, with a passed due date as late only while it is active', async () => {
    const { server, unmount } = page(site);
    expect(await screen.findByRole('heading', { level: 1, name: 'الموقع الجديد' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'افتح اللينك' })).toHaveAttribute('href', 'https://example.com/site');
    expect(screen.getByText('ابعت التصميم الأول')).toBeInTheDocument();
    expect(screen.getByText('كان لازم يخلص الأحد 3 يناير')).toBeInTheDocument();
    await waitFor(() => expect(server.calls('year')[0]).toMatchObject({ params: { year: '2027' }, query: { projectId: site.id } }));
    unmount();
    page(aProject({ ...site, status: 'paused' }));
    expect(await screen.findByText('متوقف دلوقتي')).toBeInTheDocument();
    expect(screen.queryByText(/^كان لازم يخلص/)).not.toBeInTheDocument();
  });

  it('opens a pressed day of its year in the year screen', async () => {
    const { router, container } = page(site);
    await waitFor(() => expect(container.querySelector('[data-day="2027-01-04"]')).not.toBeNull());
    const cell = container.querySelector('[data-day="2027-01-04"]');
    if (cell) await userEvent.click(cell);
    expect(router.state.location).toMatchObject({ pathname: '/year/2027', search: `?projectId=${site.id}&day=2027-01-04` });
  });

  it('adds tasks to this project, without a day', async () => {
    const { server } = page(site, [], { createTask: aTask() });
    await userEvent.type(await screen.findByRole('textbox', { name: 'مهمة جديدة' }), 'راجع الألوان{Enter}');
    await waitFor(() => expect(server.calls('createTask')[0]?.body).toEqual({ title: 'راجع الألوان', plannedDate: null, projectId: site.id }));
  });

  it('asks for finished tasks only when they are opened', async () => {
    const { server } = page(aProject({ doneTasks: 1 }));
    const fold = await screen.findByText('اللي خلص (1)');
    await screen.findByText(/^مفيش مهام مفتوحة/);
    expect(server.calls('listTasks').map((call) => call.query.state)).toEqual(['open']);
    await userEvent.click(fold);
    expect(await screen.findByRole('link', { name: 'رسم الصفحات' })).toBeInTheDocument();
    expect(server.calls('listTasks').at(-1)?.query).toEqual({ projectId: site.id, state: 'done' });
  });

  it('pauses at once when no plan is lost, late tasks included', async () => {
    const { server } = page(site, [aTask({ plannedDate: '2027-01-04' }), aTask({ id: anId(2) })], {
      updateProject: () => { server.answers.getProject = aProject({ status: 'paused' }); return aProject({ status: 'paused' }); },
    });
    await screen.findAllByRole('checkbox');
    await press('وقّفه');
    expect(await button('كمّله')).toHaveFocus();
    expect(server.calls('updateProject')[0]?.body).toEqual({ status: 'paused' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([['وقّفه', 'paused'], ['خلّصه', 'done']])('says that plans are lost before «%s», and does it only when told to', async (name, status) => {
    const running = aTask({ plannedDate: '2027-01-05', status: 'running', runningSince: '2027-01-05T09:00:00Z' });
    const { server } = page(site, [running], { updateProject: aProject({ status: status === 'done' ? 'done' : 'paused' }) });
    await screen.findAllByRole('checkbox');
    await press(name);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleDescription(/هتبقى من غير يوم.*والمهمة الشغّالة فيه هتقف/);
    expect(server.calls('updateProject')).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole('button', { name }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.calls('updateProject')[0]?.body).toEqual({ status });
  });

  it('resumes a finished one', async () => {
    const { server } = page(aProject({ status: 'done', completedAt: '2027-01-04T09:00:00Z' }), [], { updateProject: aProject() });
    expect(await screen.findByText('خلص امبارح')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'خلّصه' })).not.toBeInTheDocument();
    await press('كمّله');
    await waitFor(() => expect(server.calls('updateProject')[0]?.body).toEqual({ status: 'active' }));
  });

  it('warns that deleting changes past days, and stays when it is refused', async () => {
    const { server, router } = page(site, [], { deleteProject: refuse('INTERNAL') });
    await press(/^خيارات «الموقع الجديد»/);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'امسح' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleDescription(/هيغيّر الأيام اللي اشتغلت فيها/);
    await userEvent.click(within(dialog).getByRole('button', { name: 'امسح' }));
    expect(await screen.findByText(/حصلت مشكلة في السيرفر/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/projects/${site.id}`);
    server.answers.deleteProject = undefined;
    await userEvent.click(within(dialog).getByRole('button', { name: 'امسح' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/projects'));
  });

  it('edits everything but the kind, and can empty a field', async () => {
    const { server } = page(site, [], { listAreas: [work, learning], updateProject: site });
    await press(/^خيارات «الموقع الجديد»/);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'عدّل' }));
    const dialog = await screen.findByRole('dialog', { name: 'عدّل المشروع' });
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument();
    await userEvent.clear(within(dialog).getByLabelText('ملاحظة'));
    const link = within(dialog).getByLabelText('لينك');
    await userEvent.clear(link);
    await userEvent.type(link, 'javascript:alert(1)');
    await within(dialog).findByRole('option', { name: 'تعلّم' });
    await userEvent.selectOptions(within(dialog).getByLabelText('المجال'), 'تعلّم');
    await userEvent.click(within(dialog).getByRole('button', { name: 'احفظ' }));
    expect(link).toHaveAccessibleDescription(/اكتب لينك كامل/);
    await userEvent.clear(link);
    await userEvent.click(within(dialog).getByRole('button', { name: 'احفظ' }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(server.calls('updateProject').map((call) => call.body)).toEqual([
      { name: 'الموقع الجديد', areaId: learning.id, url: null, startDate: null, dueDate: '2027-01-03', note: null },
    ]);
  });

  it('offers neither a status nor deleting for the inbox', async () => {
    page(inbox);
    expect(await button('عدّل')).toBeInTheDocument();
    for (const name of ['وقّفه', 'خلّصه', /^خيارات «متفرقات»/]) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });

  it('says so when it does not exist, with a way back', async () => {
    fakeApi({ getProject: refuse('NOT_FOUND'), listTasks: refuse('NOT_FOUND') });
    openPage(anId(404));
    expect(await screen.findByText('الحاجة دي مش موجودة، يمكن اتمسحت.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'كل المشاريع والكورسات' })).toHaveAttribute('href', '/projects');
  });

  describe('of a course', () => {
    const lessons = Array.from({ length: 120 }, (_, n) => aTask({ id: anId(1000 + n), title: `الدرس ${n + 1}` }));

    it('adds more lessons, and says when the course is full', async () => {
      const { server } = page(course, [], { addLessons: refuse('VALIDATION', { count: 'Too many' }) });
      const count = await screen.findByRole('textbox', { name: 'عدد الدروس الجديدة' });
      expect(screen.queryByRole('textbox', { name: 'مهمة جديدة' })).not.toBeInTheDocument();
      await userEvent.type(count, '0{Enter}');
      expect(count).toHaveAccessibleDescription('اكتب رقم من 1 لـ 300.');
      expect(server.calls('addLessons')).toHaveLength(0);
      await userEvent.clear(count);
      await userEvent.type(count, '300{Enter}');
      await waitFor(() => expect(count).toHaveAccessibleDescription('الكورس بيشيل لحد 1000 درس. اكتب عدد أقل.'));
      server.answers.addLessons = course;
      await userEvent.clear(count);
      await userEvent.type(count, '٥{Enter}');
      await waitFor(() => expect(count).toHaveValue(''));
      expect(server.calls('addLessons').at(-1)).toMatchObject({ params: { id: course.id }, body: { count: 5 } });
    });

    it('lists many lessons in steps', async () => {
      page(course, lessons);
      const list = await screen.findByRole('list', { name: 'الدروس الباقية' });
      expect(within(list).getAllByRole('listitem')).toHaveLength(50);
      await press('اعرض 50 كمان');
      await press('اعرض 20 كمان');
      expect(document.activeElement?.closest('li')).toBe(document.activeElement?.closest('ul')?.children[100]);
      expect(within(list).getAllByRole('listitem')).toHaveLength(120);
      expect(screen.queryByRole('button', { name: /^اعرض/ })).not.toBeInTheDocument();
    });
  });
});
