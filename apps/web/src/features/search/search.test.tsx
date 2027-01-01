import type { Found, Project } from '@life/contract';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { aTask, anId, fakeApi, refuse, renderApp, renderScreen } from '@/app/testing';
import SearchPage from './SearchPage';

const nothing: Found = { projects: [], tasks: [], ideas: [], more: false };
const project: Project = {
  id: anId(901), name: 'موقع البنك', kind: 'project', isInbox: false, color: 'blue', area: { id: anId(800), name: 'شغل', color: 'blue' },
  status: 'active', note: null, url: null, startDate: null, dueDate: null, completedAt: null, createdAt: '2027-01-01T00:00:00Z',
  totalTasks: 0, doneTasks: 0, trackedSeconds: 0, lastActivityDate: null, labels: [],
};
const bank = aTask({ title: 'كلّم البنك' });

const open = (path = '/search') => renderScreen(<SearchPage />, { path, route: '/search' });
const field = () => screen.findByRole('searchbox', { name: 'دوّر على إيه؟' });

it('looks once for what was typed, after a pause, and keeps it in the address', async () => {
  const server = fakeApi({ search: { ...nothing, tasks: [{ task: bank, excerpt: null }] } });
  const { router } = open();
  expect(await field()).toHaveFocus();
  expect(await field()).toHaveAccessibleDescription(/اكتب كلمة من عنوان مهمة/);
  await userEvent.type(await field(), ' البنك');
  expect(await screen.findByRole('link', { name: 'كلّم البنك' })).toHaveAttribute('href', `/tasks/${bank.id}`);
  expect(server.calls('search').map(({ query }) => query)).toEqual([{ q: 'البنك' }]);
  expect(new URLSearchParams(router.state.location.search).get('q')).toBe('البنك');
  expect(screen.getByRole('status')).toHaveTextContent('نتيجة واحدة.');
});

it('does not wait after Enter', async () => {
  const server = fakeApi({ search: nothing });
  open();
  await userEvent.type(await field(), 'بنك{Enter}');
  expect(server.calls('search')).toHaveLength(1);
  expect(await screen.findByText(/مفيش مهمة ولا فكرة ولا مشروع فيه/)).toHaveTextContent('بنك');
});

it('shows projects, open and finished tasks apart, and where in the note a word was', async () => {
  const done = aTask({ id: anId(2), title: 'ادفع للبنك', status: 'done', completedAt: '2027-01-02T10:00:00Z' });
  const noted = aTask({ id: anId(3), title: 'اسأل منى' });
  fakeApi({
    search: {
      projects: [{ project, excerpt: null }],
      tasks: [{ task: bank, excerpt: null }, { task: noted, excerpt: '… رقم البنك الجديد' }, { task: done, excerpt: null }],
      ideas: [],
      more: false,
    },
  });
  open('/search?q=البنك');
  expect(within(await screen.findByRole('list', { name: 'المشاريع والكورسات' })).getByRole('link', { name: 'موقع البنك' })).toBeInTheDocument();
  const [first, second] = within(screen.getByRole('list', { name: 'المهام' })).getAllByRole('listitem');
  expect(first).not.toHaveTextContent('في الملاحظة');
  expect(second).toHaveTextContent('في الملاحظة: … رقم البنك الجديد');
  expect(within(screen.getByRole('list', { name: 'المهام اللي خلصت' })).getAllByRole('listitem')).toHaveLength(1);
  // The words came with the address: the field has them, and leaves the focus alone.
  expect(await field()).toHaveValue('البنك');
  expect(await field()).not.toHaveFocus();
  expect(screen.getByRole('status')).toHaveTextContent('4 نتايج.');
});

it('says when there are more tasks than it shows', async () => {
  fakeApi({ search: { ...nothing, tasks: [{ task: bank, excerpt: null }], more: true } });
  open('/search?q=ا');
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('فيه مهام أكتر'));
});

it('shows nothing once the field is emptied, and does not ask', async () => {
  const server = fakeApi({ search: { ...nothing, tasks: [{ task: bank, excerpt: null }] } });
  open('/search?q=بنك');
  await screen.findByRole('link', { name: 'كلّم البنك' });
  await userEvent.clear(await field());
  await waitFor(() => expect(screen.queryByRole('link', { name: 'كلّم البنك' })).not.toBeInTheDocument());
  expect(server.calls('search')).toHaveLength(1);
});

it('can be tried again after a failure', async () => {
  const server = fakeApi({ search: refuse('INTERNAL') });
  open('/search?q=بنك');
  await screen.findByRole('alert');
  server.answers.search = { ...nothing, tasks: [{ task: bank, excerpt: null }] };
  await userEvent.click(screen.getByRole('button', { name: 'جرّب تاني' }));
  expect(await screen.findByRole('link', { name: 'كلّم البنك' })).toBeInTheDocument();
});

it('starts again when the magnifier in the header is pressed', async () => {
  const today = {
    date: '2027-01-05', running: null, tasks: [], overdue: [], attention: [], suggestions: [],
    summary: { date: '2027-01-05', state: 'open' as const, trackedSeconds: 0, doneCount: 0, plannedCount: 0 },
  };
  fakeApi({ today, search: nothing });
  renderApp('/search?q=بنك');
  expect(await field()).toHaveValue('بنك');
  await userEvent.click(screen.getByRole('link', { name: 'البحث' }));
  await waitFor(async () => expect(await field()).toHaveValue(''));
});
