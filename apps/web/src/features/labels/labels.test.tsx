import type { Label } from '@life/contract';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aTask, anId, fakeApi, refuse, renderScreen } from '@/app/testing';
import { Labels } from '@/features/settings/Labels';
import { TaskList } from '@/tasks/TaskList';
import LabelPage from './LabelPage';

beforeEach(() => { vi.useFakeTimers({ now: new Date('2027-01-06T10:00:00Z'), toFake: ['Date'] }); });

const call: Label = { id: anId(1), name: 'مكالمة', color: 'blue', icon: 'phone' };
const wait: Label = { id: anId(2), name: 'مستني رد', color: 'amber', icon: 'wait' };
const press = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }));

describe('on a task', () => {
  const openMenu = () => press('علامات «ادفع فاتورة النت»');

  it('are put on and taken off from its row', async () => {
    const task = aTask({ labels: [call] });
    const server = fakeApi({ listLabels: [call, wait], updateTask: { ...task, labels: [call, wait] } });
    renderScreen(<TaskList tasks={[task]} label="tasks" />);
    expect(screen.getByRole('link', { name: 'مكالمة' })).toHaveAttribute('href', `/labels/${call.id}`);
    await openMenu();
    await userEvent.click(await screen.findByText('مستني رد'));
    await waitFor(() => expect(server.calls('updateTask')[0]).toMatchObject({ params: { id: task.id }, body: { labelIds: [call.id, wait.id] } }));
  });

  it('can be made on the spot, and go on it at once', async () => {
    const server = fakeApi({ listLabels: [], createLabel: call, updateTask: aTask({ labels: [call] }) });
    renderScreen(<TaskList tasks={[aTask()]} label="tasks" />);
    await openMenu();
    await userEvent.click(await screen.findByRole('menuitem', { name: 'علامة جديدة' }));
    await userEvent.type(await screen.findByLabelText('الاسم'), ' مكالمة {Enter}');
    await waitFor(() => expect(server.calls('updateTask')[0]?.body).toEqual({ labelIds: [call.id] }));
    expect(server.calls('createLabel')[0]?.body).toEqual({ name: 'مكالمة', color: 'pink', icon: 'tag' });
  });
});

describe('in the settings', () => {
  it('need a name, and say at the field when it is taken', async () => {
    const server = fakeApi({ listLabels: [call], createLabel: refuse('LABEL_NAME_TAKEN') });
    renderScreen(<Labels />);
    await press('علامة جديدة');
    const name = await screen.findByLabelText('الاسم');
    await userEvent.type(name, '{Enter}');
    expect(name).toHaveAccessibleDescription('اكتب اسم للعلامة، لحد 30 حرف.');
    expect(server.calls('createLabel')).toHaveLength(0);
    await userEvent.type(name, 'مكالمة{Enter}');
    await waitFor(() => expect(server.calls('createLabel')).toHaveLength(1));
    await waitFor(() => expect(name).toHaveAccessibleDescription(/بنفس الاسم/));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('are changed, and deleted after asking', async () => {
    const server = fakeApi({ listLabels: [call], updateLabel: call, deleteLabel: undefined });
    renderScreen(<Labels />);
    await press('عدّل علامة «مكالمة»');
    expect(await screen.findByLabelText('الاسم')).toHaveValue('مكالمة');
    await userEvent.click(screen.getByRole('radio', { name: 'نجمة' }));
    await press('احفظ');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.calls('updateLabel')[0]).toMatchObject({ params: { id: call.id }, body: { name: 'مكالمة', color: 'blue', icon: 'star' } });

    await press('امسح علامة «مكالمة»');
    const dialog = await screen.findByRole('dialog', { name: 'تمسح علامة «مكالمة»؟' });
    expect(server.calls('deleteLabel')).toHaveLength(0);
    server.answers.listLabels = [];
    await userEvent.click(within(dialog).getByRole('button', { name: 'امسح' }));
    expect(await screen.findByText(/لسه ما عملتش علامات/)).toBeInTheDocument();
    expect(server.calls('deleteLabel')[0]?.params).toEqual({ id: call.id });
  });
});

describe('the page of a label', () => {
  const open = (id: string) => renderScreen(<LabelPage />, { path: `/labels/${id}`, route: '/labels/:id' });

  it('shows its open tasks, and loads the finished ones only when they are opened', async () => {
    const server = fakeApi({
      listLabels: [call, wait],
      listProjects: [],
      listTasks: ({ query }) => (query?.state === 'done' ? [aTask({ id: anId(12), title: 'خلصانة', status: 'done' })] : [aTask({ labels: [call] })]),
    });
    open(call.id);
    expect(await screen.findByRole('link', { name: 'ادفع فاتورة النت' })).toBeInTheDocument();
    expect(server.calls('listTasks').map(({ query }) => query)).toEqual([{ labelId: call.id, state: 'open' }]);
    await userEvent.click(screen.getByText('المهام اللي خلصت'));
    expect(await screen.findByRole('link', { name: 'خلصانة' })).toBeInTheDocument();
  });

  it('is not found when there is no such label', async () => {
    const server = fakeApi({ listLabels: [call] });
    open(anId(99));
    expect(await screen.findByRole('heading', { name: 'الصفحة دي مش موجودة' })).toBeInTheDocument();
    expect(server.calls('listTasks')).toHaveLength(0);
  });
});
