import type { Today } from '@life/contract';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useApi } from '@/lib/data';
import { Gate } from './Gate';
import { useSignOut } from './session';
import { aTask, aUser, fakeApi, refuse, renderApp } from './testing';

vi.mock('@/features/today/TodayPage', () => ({ default: () => <h1>today page</h1> }));
vi.mock('@/features/week/WeekPage', () => ({ default: () => <h1>week page</h1> }));
vi.mock('@/features/projects/ProjectsPage', () => ({ default: () => <h1>projects page</h1> }));
vi.mock('@/features/year/YearPage', () => ({ default: () => { throw new Error('broken screen'); } }));

const today = (parts: Partial<Today> = {}): Today => ({
  date: '2027-01-05',
  summary: { date: '2027-01-05', state: 'open', trackedSeconds: 0, doneCount: 0, plannedCount: 0 },
  running: null, tasks: [], overdue: [], attention: [], suggestions: [],
  ...parts,
});
const status = (registrationOpen: boolean) => ({ registrationOpen, setupCodeRequired: false });
const nobody = { me: refuse('UNAUTHENTICATED'), refresh: refuse('UNAUTHENTICATED') };

describe('the gate', () => {
  it('sends a visitor to sign in, then back to the address they asked for', async () => {
    const server = fakeApi({ ...nobody, authStatus: status(false), login: aUser(), today: today() });
    const { router } = renderApp('/week/2027-01-02?from=mail');
    await userEvent.type(await screen.findByLabelText('الإيميل'), 'Me@Example.com');
    expect(router.state.location.pathname).toBe('/login');
    server.answers.me = aUser();
    await userEvent.type(screen.getByLabelText('الباسورد'), 'long enough{Enter}');
    expect(await screen.findByText('week page')).toBeInTheDocument();
    expect(router.state.location.pathname + router.state.location.search).toBe('/week/2027-01-02?from=mail');
    expect(server.calls('login')[0]?.body).toEqual({ email: 'me@example.com', password: 'long enough' });
  });

  it('sends the first visitor ever to create the account', async () => {
    fakeApi({ ...nobody, authStatus: status(true) });
    const { router } = renderApp('/projects');
    expect(await screen.findByRole('heading', { name: 'نبدأ بحسابك' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/welcome');
  });

  it('asks to sign in again when the session ends while the app is open', async () => {
    const server = fakeApi({ ...nobody, me: aUser(), today: refuse('UNAUTHENTICATED'), authStatus: status(false) });
    const { router } = renderApp('/projects');
    await screen.findByLabelText('الإيميل');
    expect(router.state.location.pathname).toBe('/login');
    expect(server.calls('refresh')).toHaveLength(1);
  });

  it('says so when the server cannot be reached, and tries again', async () => {
    const server = fakeApi({ me: refuse('OFFLINE'), today: today() });
    renderApp('/projects');
    expect(await screen.findByRole('alert')).toHaveTextContent('مش عارفين نوصل للسيرفر');
    server.answers.me = aUser();
    await userEvent.click(screen.getByRole('button', { name: 'جرّب تاني' }));
    expect(await screen.findByText('projects page')).toBeInTheDocument();
  });

  it('switches to the language of the account', async () => {
    fakeApi({ me: aUser({ locale: 'en' }), today: today() });
    renderApp('/projects');
    expect(await screen.findByRole('link', { name: 'Projects' })).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('dir', 'ltr');
    expect(document.documentElement).toHaveAttribute('lang', 'en');
  });

  it('leads to the sign-in page when an account made in this visit is signed out', async () => {
    const server = fakeApi({ ...nobody, authStatus: status(true), register: aUser(), today: refuse('UNAUTHENTICATED') });
    const { router } = renderApp('/projects');
    await userEvent.type(await screen.findByLabelText('اسمك'), 'سلمى');
    await userEvent.type(screen.getByLabelText('الإيميل'), 'me@example.com');
    await userEvent.type(screen.getByLabelText('الباسورد'), 'ten letters');
    await userEvent.click(screen.getByRole('button', { name: 'اعمل الحساب' }));
    expect(await screen.findByRole('heading', { name: 'سجّل دخولك' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(server.calls('authStatus')).toHaveLength(1);
  });

  it('forgets everything on signing out, and does not come back to the old address', async () => {
    function Leave() {
      const signOut = useSignOut();
      const projects = useApi('listProjects', {});
      return <button type="button" onClick={() => signOut.mutate()}>{projects.data ? 'leave' : '…'}</button>;
    }
    const server = fakeApi({ listProjects: [], logout: undefined, authStatus: status(false), refresh: refuse('UNAUTHENTICATED') });
    const { router } = renderApp('/settings', [
      { Component: Gate, children: [{ path: '/settings', Component: Leave }] },
      { path: '/login', element: <p>sign in here</p> },
    ]);
    await userEvent.click(await screen.findByText('leave'));
    await screen.findByText('sign in here');
    expect(router.state.location.state).toEqual({ from: '/' });
    expect(server.calls('listProjects')).toHaveLength(1);
  });
});

describe('the shell', () => {
  it('leads to the five places and marks the one that is open', async () => {
    fakeApi({ today: today() });
    const { router } = renderApp('/week/2027-01-02');
    const nav = await screen.findByRole('navigation', { name: 'شاشات البرنامج' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['اليوم', 'الأسبوع', 'السنة', 'المشاريع', 'الفلوس']);
    expect(links.map((link) => link.getAttribute('aria-current'))).toEqual([null, 'page', null, null, null]);
    await userEvent.click(within(nav).getByRole('link', { name: 'المشاريع' }));
    await screen.findByText('projects page');
    expect(router.state.location.pathname).toBe('/projects');
    expect(within(nav).getByRole('link', { name: 'المشاريع' })).toHaveAttribute('aria-current', 'page');
  });

  it('moves the focus into a new screen, but not when the same screen shows another week', async () => {
    fakeApi({ today: today() });
    const { router } = renderApp('/week/2027-01-02');
    const link = await screen.findByRole('link', { name: 'الأسبوع' });
    link.focus();
    await router.navigate('/week/2027-01-09');
    expect(link).toHaveFocus();
    await userEvent.click(screen.getByRole('link', { name: 'المشاريع' }));
    await screen.findByText('projects page');
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
  });

  it('has a link that skips to the content', async () => {
    fakeApi({ today: today() });
    renderApp('/projects');
    await screen.findByText('projects page');
    await userEvent.tab();
    expect(screen.getByText('روح للمحتوى')).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('keeps the way out when a screen breaks', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fakeApi({ today: today() });
    renderApp('/year');
    expect(await screen.findByRole('heading', { name: 'الصفحة ما فتحتش' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'المشاريع' }));
    expect(await screen.findByText('projects page')).toBeInTheDocument();
  });

  it('says when an address does not exist', async () => {
    fakeApi({ today: today() });
    renderApp('/nothing/here');
    expect(await screen.findByRole('heading', { name: 'الصفحة دي مش موجودة' })).toBeInTheDocument();
    expect(document.title).toBe('الصفحة دي مش موجودة | نتيجة');
    expect(screen.getByRole('link', { name: 'افتح صفحة اليوم' })).toHaveAttribute('href', '/');
  });
});

describe('the running task in the shell', () => {
  const running = aTask({ title: 'مذاكرة', status: 'running', runningSince: new Date(Date.now() - 65_000).toISOString() });

  it('shows on other screens with its timer, and pauses from there', async () => {
    const server = fakeApi({ today: today({ running }), stopTask: aTask({ status: 'started' }) });
    renderApp('/projects');
    const strip = await screen.findByRole('region', { name: 'شغّالة دلوقتي' });
    expect(within(strip).getByRole('link', { name: 'مذاكرة' })).toHaveAttribute('href', `/tasks/${running.id}`);
    expect(within(strip).getByRole('timer')).toHaveTextContent(/^1:0\d$/);
    server.answers.today = today();
    await userEvent.click(within(strip).getByRole('button', { name: 'وقّف «مذاكرة»' }));
    await waitFor(() => expect(strip).not.toBeInTheDocument());
    expect(server.calls('stopTask')[0]?.params).toEqual({ id: running.id });
  });

  it('starts its title from the side of the page, whatever its language', async () => {
    fakeApi({ today: today({ running: { ...running, title: 'Fix login bug' } }) });
    renderApp('/projects');
    const link = await screen.findByRole('link', { name: 'Fix login bug' });
    expect(link).not.toHaveAttribute('dir');
    expect(link.querySelector('bdi')).toHaveTextContent('Fix login bug');
  });

  it('comes back when pausing fails', async () => {
    fakeApi({ today: today({ running }), stopTask: refuse('INTERNAL') });
    renderApp('/projects');
    await userEvent.click(await screen.findByRole('button', { name: 'وقّف «مذاكرة»' }));
    expect(await screen.findByText(/حصلت مشكلة في السيرفر/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'شغّالة دلوقتي' })).toBeInTheDocument();
  });

  it('stays out of Today, which shows it itself', async () => {
    fakeApi({ today: today({ running }) });
    const { router } = renderApp('/projects');
    await screen.findByRole('region', { name: 'شغّالة دلوقتي' });
    await router.navigate('/');
    await screen.findByText('today page');
    expect(screen.queryByRole('region', { name: 'شغّالة دلوقتي' })).not.toBeInTheDocument();
  });
});
