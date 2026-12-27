import type { Area, User } from '@life/contract';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { aUser, anId, fakeApi, refuse, renderApp } from '@/app/testing';

const area = (n: number, name: string, parts: Partial<Area> = {}): Area =>
  ({ id: anId(n), name, color: 'slate', sortOrder: n, projectCount: 0, ...parts });
const areas = [area(0, 'شخصي', { projectCount: 1 }), area(1, 'شغل', { color: 'blue', projectCount: 3 }), area(2, 'صحة', { color: 'teal' })];

const today = {
  date: '2027-01-05', running: null, tasks: [], overdue: [], attention: [], suggestions: [],
  summary: { date: '2027-01-05', state: 'open', trackedSeconds: 0, doneCount: 0, plannedCount: 0 },
} as const;

async function open(answers: Parameters<typeof fakeApi>[0] = {}) {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const server = fakeApi({ listAreas: areas, listLabels: [], today: { ...today, tasks: [], overdue: [], attention: [], suggestions: [] }, ...answers });
  const view = renderApp('/settings');
  await screen.findByRole('heading', { name: 'الإعدادات' });
  return { server, ...view };
}
const press = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }));

describe('your details', () => {
  /** Saves what it is sent, as the server does. */
  function saving() {
    let user = aUser();
    return {
      me: () => user,
      updateMe: ({ body }: { body: Partial<User> }) => (user = { ...user, ...body }),
    };
  }

  it('are saved together, and the language changes at once', async () => {
    const { server } = await open(saving());
    const name = screen.getByLabelText('اسمك');
    await userEvent.clear(name);
    await userEvent.type(name, 'منى');
    await userEvent.selectOptions(screen.getByLabelText('لغة البرنامج'), 'en');
    await userEvent.selectOptions(screen.getByLabelText('أول يوم في الأسبوع'), 'الاثنين');
    await userEvent.selectOptions(screen.getByLabelText('وقتك المتاح في اليوم'), 'من غير حد');
    await press('احفظ');
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('dir', 'ltr');
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(server.calls('updateMe')[0]?.body).toEqual({ displayName: 'منى', locale: 'en', timeZone: 'Africa/Cairo', weekStart: 1, dayMinutes: null });
  });

  it('warn that old sessions can move before another time zone is saved', async () => {
    const { server } = await open(saving());
    const zone = screen.getByLabelText('المنطقة الزمنية');
    expect(zone).toHaveValue('Africa/Cairo');
    expect(document.querySelectorAll('#time-zones option').length).toBeGreaterThan(300);
    expect(screen.queryByText(/جلسة قديمة تتنقل/)).not.toBeInTheDocument();
    await userEvent.clear(zone);
    await userEvent.type(zone, 'asia/riyadh');
    expect(zone).toHaveAccessibleDescription(/جلسة قديمة تتنقل/);
    expect(server.calls('updateMe')).toHaveLength(0);
    await press('احفظ');
    await waitFor(() => expect(server.calls('updateMe')[0]?.body).toMatchObject({ timeZone: 'Asia/Riyadh' }));
    await waitFor(() => expect(screen.queryByText(/جلسة قديمة تتنقل/)).not.toBeInTheDocument());
  });

  it('are not sent with an unknown time zone or without a name', async () => {
    const { server } = await open(saving());
    await userEvent.clear(screen.getByLabelText('المنطقة الزمنية'));
    await userEvent.type(screen.getByLabelText('المنطقة الزمنية'), 'cairo');
    await userEvent.clear(screen.getByLabelText('اسمك'));
    await press('احفظ');
    expect(screen.getByLabelText('المنطقة الزمنية')).toBeInvalid();
    expect(screen.getByLabelText('اسمك')).toBeInvalid();
    expect(screen.getByLabelText('اسمك')).toHaveFocus();
    expect(server.calls('updateMe')).toHaveLength(0);
  });

  it('say when saving failed and keep what was written', async () => {
    await open({ updateMe: refuse('INTERNAL') });
    await userEvent.type(screen.getByLabelText('اسمك'), ' علي');
    await press('احفظ');
    expect(await screen.findByRole('alert')).toHaveTextContent('حصلت مشكلة في السيرفر');
    expect(screen.getByLabelText('اسمك')).toHaveValue('سلمى علي');
  });
});

it('changes the theme at once and remembers it on this device', async () => {
  await open();
  await userEvent.selectOptions(screen.getByLabelText('الألوان'), 'غامق');
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(localStorage.getItem('theme')).toBe('dark');
});

it('turns the sounds off and on at once and remembers it on this device', async () => {
  await open();
  const sounds = screen.getByRole('checkbox', { name: 'أصوات البرنامج' });
  expect(sounds).toBeChecked();
  await userEvent.click(sounds);
  expect(sounds).not.toBeChecked();
  expect(localStorage.getItem('sounds')).toBe('off');
  await userEvent.click(sounds);
  expect(sounds).toBeChecked();
  expect(localStorage.getItem('sounds')).toBe('on');
});

describe('changing the password', () => {
  const fill = async (current: string, next: string) => {
    for (const [label, text] of [['الباسورد الحالي', current], ['الباسورد الجديد', next]] as const) {
      await userEvent.clear(screen.getByLabelText(label));
      await userEvent.type(screen.getByLabelText(label), text);
    }
    await press('غيّر الباسورد');
  };

  it('empties the form and says that other devices are signed out', async () => {
    const { server } = await open({ changePassword: undefined });
    await fill('the old one', 'a longer new one');
    expect(await screen.findByText(/أي جهاز تاني لازم يسجّل دخوله/)).toBeInTheDocument();
    expect(server.calls('changePassword')[0]?.body).toEqual({ currentPassword: 'the old one', newPassword: 'a longer new one' });
    expect(screen.getByLabelText('الباسورد الحالي')).toHaveValue('');
  });

  it('marks a wrong current password, and asks for ten letters before sending', async () => {
    const { server } = await open({ changePassword: refuse('WRONG_PASSWORD') });
    await fill('nope', 'short');
    expect(screen.getByLabelText('الباسورد الجديد')).toBeInvalid();
    expect(server.calls('changePassword')).toHaveLength(0);
    await fill('nope', 'a longer new one');
    await waitFor(() => expect(screen.getByLabelText('الباسورد الحالي')).toBeInvalid());
    expect(screen.getByLabelText('الباسورد الحالي')).toHaveAccessibleDescription('الباسورد الحالي غلط.');
    expect(screen.getByLabelText('الباسورد الحالي')).toHaveFocus();
  });
});

describe('areas', () => {
  const names = () => within(screen.getByRole('list', { name: 'المجالات' })).getAllByRole('listitem').map((row) => row.querySelector('p')?.textContent);
  const choose = async (name: string, what: string) => {
    await press(`خيارات «${name}»`);
    await userEvent.click(await screen.findByRole('menuitem', { name: what }));
  };

  /** Keeps its areas in order, as the server does. */
  function keeping() {
    let kept = [...areas];
    return {
      listAreas: () => [...kept].sort((a, b) => a.sortOrder - b.sortOrder),
      updateArea: async ({ params, body }: { params: { id: string }; body: Partial<Area> }) => {
        // Slower than the next press.
        await new Promise((resolve) => setTimeout(resolve, 60));
        kept = kept.map((one) => (one.id === params.id ? { ...one, ...body } : one));
        return kept.find((one) => one.id === params.id) ?? refuse('NOT_FOUND');
      },
    };
  }

  it('move with quick presses, keep the focus, and stop at the top', async () => {
    const { server } = await open(keeping());
    const up = await screen.findByRole('button', { name: 'ارفع «صحة»' });
    await userEvent.click(up);
    await userEvent.click(up);
    expect(names()).toEqual(['صحة', 'شخصي', 'شغل']);
    expect(up).toHaveFocus();
    await userEvent.click(up);
    await waitFor(() => expect(server.calls('listAreas')).toHaveLength(3));
    // Two moves, each of which changes the places of two areas.
    expect(server.calls('updateArea')).toHaveLength(4);
    expect(names()).toEqual(['صحة', 'شخصي', 'شغل']);
  });

  it('go back to their order when moving is refused', async () => {
    await open({ updateArea: refuse('INTERNAL') });
    await press('نزّل «شخصي»');
    expect(await screen.findByText(/حصلت مشكلة في السيرفر/)).toBeInTheDocument();
    await waitFor(() => expect(names()).toEqual(['شخصي', 'شغل', 'صحة']));
  });

  it('are added with a color that no other has, and a taken name is said at its field', async () => {
    const { server } = await open({ createArea: refuse('AREA_NAME_TAKEN') });
    await screen.findByText('3 مشاريع');
    await press('ضيف مجال');
    const dialog = within(await screen.findByRole('dialog', { name: 'ضيف مجال' }));
    const name = dialog.getByLabelText('اسم المجال');
    expect(name).toHaveFocus();
    expect(dialog.getByRole('radio', { name: 'بنفسجي' })).toBeChecked();
    await userEvent.type(name, 'صحة{Enter}');
    await waitFor(() => expect(name).toHaveAccessibleDescription(/فيه مجال بنفس الاسم/));

    server.answers.createArea = area(3, 'البيت');
    server.answers.listAreas = [...areas, area(3, 'البيت')];
    await userEvent.clear(name);
    await userEvent.type(name, 'البيت');
    await userEvent.click(dialog.getByRole('radio', { name: 'بني' }));
    await userEvent.click(dialog.getByRole('button', { name: 'ضيف' }));
    await waitFor(() => expect(names()).toContain('البيت'));
    expect(server.calls('createArea')[1]?.body).toEqual({ name: 'البيت', color: 'brown' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('are renamed from their menu', async () => {
    const { server } = await open(keeping());
    await choose('شغل', 'عدّل');
    const name = await screen.findByLabelText('اسم المجال');
    expect(name).toHaveValue('شغل');
    expect(screen.getByRole('radio', { name: 'أزرق' })).toBeChecked();
    await userEvent.clear(name);
    await press('احفظ');
    expect(name).toBeInvalid();
    await userEvent.type(name, 'الشركة{Enter}');
    await waitFor(() => expect(names()).toEqual(['شخصي', 'الشركة', 'صحة']));
    expect(server.calls('updateArea')[0]).toMatchObject({ params: { id: anId(1) }, body: { name: 'الشركة', color: 'blue' } });
  });

  it('with projects say why they cannot be deleted', async () => {
    const { server } = await open();
    await choose('شغل', 'امسح');
    const dialog = await screen.findByRole('dialog', { name: /مينفعش تمسح/ });
    expect(dialog).toHaveAccessibleDescription(/فيه مشاريع. انقلها لمجال تاني الأول/);
    expect(within(dialog).queryByRole('button', { name: 'امسح' })).not.toBeInTheDocument();
    expect(server.calls('deleteArea')).toHaveLength(0);
  });

  it('without projects are deleted after asking, and the focus stays on the page', async () => {
    const { server } = await open({ deleteArea: undefined });
    await choose('صحة', 'امسح');
    const dialog = within(await screen.findByRole('dialog', { name: /تمسح/ }));
    server.answers.listAreas = areas.slice(0, 2);
    await userEvent.click(dialog.getByRole('button', { name: 'امسح' }));
    await waitFor(() => expect(names()).toEqual(['شخصي', 'شغل']));
    expect(server.calls('deleteArea')[0]?.params).toEqual({ id: anId(2) });
    await waitFor(() => expect(screen.getByRole('button', { name: 'ضيف مجال' })).toHaveFocus());
  });
});

describe('signing out', () => {
  it('leads to the sign-in page', async () => {
    const { router } = await open({ logout: undefined, authStatus: { registrationOpen: false, setupCodeRequired: false } });
    await press('اخرج من الحساب');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it('says when it did not work', async () => {
    const { router } = await open({ logout: refuse('OFFLINE') });
    await press('اخرج من الحساب');
    expect(await screen.findByRole('alert')).toHaveTextContent('مش عارفين نوصل للسيرفر');
    expect(router.state.location.pathname).toBe('/settings');
  });
});
