import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { aUser, fakeApi, refuse, renderApp } from '@/app/testing';

vi.mock('@/features/today/TodayPage', () => ({ default: () => <h1>today page</h1> }));

const open = { registrationOpen: true, setupCodeRequired: false };
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

describe('creating the account', () => {
  async function fillIn() {
    await userEvent.type(await screen.findByLabelText('اسمك'), 'سلمى');
    await userEvent.type(screen.getByLabelText('الإيميل'), 'Salma@Example.com');
    await userEvent.type(screen.getByLabelText('الباسورد'), 'ten letters');
  }

  it('shows the time zone of the device, and registers with the one that was chosen', async () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
      .mockReturnValue({ timeZone: 'Africa/Cairo' } as Intl.ResolvedDateTimeFormatOptions);
    const server = fakeApi({ authStatus: open, register: aUser() });
    const { router } = renderApp('/welcome');
    await fillIn();
    vi.restoreAllMocks();
    const zone = screen.getByLabelText('المنطقة الزمنية');
    expect(zone).toHaveValue('Africa/Cairo');
    expect(screen.queryByLabelText('كود الإعداد')).not.toBeInTheDocument();
    await userEvent.selectOptions(zone, 'Asia/Riyadh');
    await press('اعمل الحساب');
    const today = await screen.findByText('today page');
    await waitFor(() => expect(server.calls('me')).toHaveLength(1));
    expect(today).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(server.calls('register')[0]?.body).toEqual({
      displayName: 'سلمى', email: 'salma@example.com', password: 'ten letters', timeZone: 'Asia/Riyadh', locale: 'ar',
    });
  });

  it('says the password rule before typing, and marks each wrong field without asking the server', async () => {
    const server = fakeApi({ authStatus: { ...open, setupCodeRequired: true } });
    renderApp('/welcome');
    const password = await screen.findByLabelText('الباسورد');
    expect(password).toHaveAccessibleDescription(/10 حروف أو أكتر/);
    await userEvent.type(password, 'short');
    await press('اعمل الحساب');
    for (const label of ['اسمك', 'الإيميل', 'الباسورد', 'كود الإعداد']) expect(screen.getByLabelText(label)).toBeInvalid();
    expect(screen.getByLabelText('المنطقة الزمنية')).toBeValid();
    expect(screen.getByLabelText('اسمك')).toHaveFocus();
    expect(password).toHaveValue('short');
    expect(server.calls('register')).toHaveLength(0);
  });

  it('shows a wrong setup code at its field', async () => {
    const server = fakeApi({ authStatus: { ...open, setupCodeRequired: true }, register: refuse('SETUP_CODE_INVALID') });
    renderApp('/welcome');
    await fillIn();
    await userEvent.type(screen.getByLabelText('كود الإعداد'), 'guess');
    await press('اعمل الحساب');
    await waitFor(() => expect(screen.getByLabelText('كود الإعداد')).toBeInvalid());
    expect(screen.getByLabelText('كود الإعداد')).toHaveFocus();
    expect(server.calls('register')[0]?.body).toMatchObject({ setupCode: 'guess' });
  });

  it('shows what the server says about a field, and other failures above the button', async () => {
    const server = fakeApi({ authStatus: open, register: refuse('VALIDATION', { email: 'Invalid email address' }) });
    renderApp('/welcome');
    await fillIn();
    await press('اعمل الحساب');
    await waitFor(() => expect(screen.getByLabelText('الإيميل')).toBeInvalid());
    expect(screen.queryByText('Invalid email address')).not.toBeInTheDocument();
    server.answers.register = refuse('RATE_LIMITED');
    await press('اعمل الحساب');
    expect(await screen.findByRole('alert')).toHaveTextContent('استنى ربع ساعة');
    expect(screen.getByLabelText('الإيميل')).toBeValid();
  });

  it('leads to signing in when the account already exists', async () => {
    const server = fakeApi({
      authStatus: open,
      register: () => {
        server.answers.authStatus = { ...open, registrationOpen: false };
        return refuse('REGISTRATION_CLOSED');
      },
    });
    const { router } = renderApp('/welcome');
    await fillIn();
    await press('اعمل الحساب');
    expect(await screen.findByRole('heading', { name: 'سجّل دخولك' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.getByText('فيه حساب موجود بالفعل. سجّل دخولك بيه.')).toBeInTheDocument();
  });

  it('switches language without losing what was typed, and registers in that language', async () => {
    const server = fakeApi({ authStatus: open, register: aUser({ locale: 'en' }), me: aUser({ locale: 'en' }) });
    renderApp('/welcome');
    await fillIn();
    await press('English');
    expect(document.documentElement).toHaveAttribute('dir', 'ltr');
    expect(screen.getByLabelText('Your name')).toHaveValue('سلمى');
    expect(document.title).toBe('Start with your account | Natiga');
    await press('Create account');
    await screen.findByText('today page');
    expect(server.calls('register')[0]?.body).toMatchObject({ locale: 'en' });
  });
});

describe('signing in', () => {
  const closed = { registrationOpen: false, setupCodeRequired: false };

  it('opens Today when no other address was asked for', async () => {
    fakeApi({ authStatus: closed, login: aUser() });
    const { router } = renderApp('/login');
    await userEvent.type(await screen.findByLabelText('الإيميل'), 'me@example.com');
    await userEvent.type(screen.getByLabelText('الباسورد'), 'x{Enter}');
    await screen.findByText('today page');
    expect(router.state.location.pathname).toBe('/');
  });

  it('says that the email or the password is wrong, and keeps the email', async () => {
    fakeApi({ authStatus: closed, login: refuse('INVALID_CREDENTIALS') });
    renderApp('/login');
    await userEvent.type(await screen.findByLabelText('الإيميل'), 'me@example.com');
    await userEvent.type(screen.getByLabelText('الباسورد'), 'wrong');
    await press('ادخل');
    expect(await screen.findByRole('alert')).toHaveTextContent('الإيميل أو الباسورد غلط');
    expect(screen.getByLabelText('الإيميل')).toHaveValue('me@example.com');
  });

  it('asks for a full email before asking the server', async () => {
    const server = fakeApi({ authStatus: closed });
    renderApp('/login');
    await userEvent.type(await screen.findByLabelText('الإيميل'), 'me');
    await press('ادخل');
    expect(screen.getByLabelText('الإيميل')).toBeInvalid();
    expect(screen.getByLabelText('الباسورد')).toBeInvalid();
    expect(server.calls('login')).toHaveLength(0);
  });

  it('leads to creating the account when there is none', async () => {
    fakeApi({ authStatus: open });
    const { router } = renderApp('/login');
    await screen.findByRole('heading', { name: 'نبدأ بحسابك' });
    expect(router.state.location.pathname).toBe('/welcome');
  });
});
