import type { Money, MoneyCategory, MoneyEntry } from '@life/contract';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { anId, fakeApi, refuse, renderScreen } from '@/app/testing';
import { parseAmount } from './amounts';
import MoneyPage from './MoneyPage';

beforeEach(() => { vi.useFakeTimers({ now: new Date('2027-01-06T10:00:00Z'), toFake: ['Date'] }); });

const food: MoneyCategory = { id: anId(1), name: 'أكل وشرب', monthlyLimit: 50_000, spent: 0 };
const anEntry = (parts: Partial<MoneyEntry> = {}): MoneyEntry =>
  ({ id: anId(10), kind: 'expense', amount: 9950, date: '2027-01-06', note: 'عيش', categoryId: food.id, ...parts });

/** From the 26th to the 25th, with 20 days left until the next salary. */
const aMonth = (parts: Partial<Money> = {}): Money => ({
  start: '2026-12-26', end: '2027-01-25', today: '2027-01-06', income: 0, spent: 0, saved: 0, invested: 0, carried: 0, left: 0,
  hasSalary: true, lastSalary: null, totals: { saved: 0, invested: 0 }, categories: [food], entries: [], months: [], ...parts,
});

async function open(money: Partial<Money> = {}, answers: Parameters<typeof fakeApi>[0] = {}, path = '/money') {
  const server = fakeApi({ money: aMonth(money), ...answers });
  const view = renderScreen(<MoneyPage />, { path, route: '/money/:date?' });
  await screen.findByRole('heading', { name: 'حركات الشهر' });
  return { server, ...view };
}
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

it('reads amounts as people write them, in hundredths', () => {
  expect(['150', '99.5', '1,250.50', ' 1 250 ', '٩٩٫٥٠', '١٬٢٥٠', '0.29'].map(parseAmount)).toEqual([15_000, 9950, 125_050, 125_000, 9950, 125_000, 29]);
  for (const text of ['', '0', '0.00', '-5', '1.005', '1.2.3', 'abc', '1234567890']) expect(parseAmount(text), text).toBeUndefined();
});

describe('the month', () => {
  it('is asked for by its payday, and leads to the ones beside it', async () => {
    const { server } = await open({}, {}, '/money/2027-01-10');
    expect(server.calls('money')[0]?.params).toEqual({ date: '2026-12-26' });
    expect(screen.getByRole('link', { name: 'الشهر اللي قبله' })).toHaveAttribute('href', '/money/2026-11-26');
    expect(screen.getByRole('link', { name: 'الشهر اللي بعده' })).toHaveAttribute('href', '/money/2027-01-26');
  });

  it('says what is left and what that is for each day until the salary', async () => {
    await open({ left: 100_000 });
    expect(screen.getByRole('heading', { name: 'فاضل معاك' }).parentElement).toHaveTextContent(/1,000 جنيه.*باقي 20 يوم على المرتب. تقدر تصرف 50 جنيه في اليوم/);
  });

  it('warns when more was spent than there is, without an amount for each day', async () => {
    await open({ left: -100 });
    expect(screen.getByText('صرفت أكتر من اللي معاك.')).toBeInTheDocument();
    expect(screen.queryByText(/تقدر تصرف/)).not.toBeInTheDocument();
  });

  it('warns about a category past its limit, but not at the limit', async () => {
    await open({ spent: 101_000, categories: [{ ...food, spent: 51_000 }, { id: anId(2), name: 'مواصلات', monthlyLimit: 50_000, spent: 50_000 }] });
    expect(screen.getAllByText(/عدّيت الحد/).map((text) => text.textContent)).toEqual(['عدّيت الحد بـ 10 جنيه']);
  });

  it('offers the last salary until this one is written down', async () => {
    const { server } = await open({ hasSalary: false, lastSalary: 1_000_000 }, { createMoneyEntry: anEntry({ kind: 'salary' }) });
    await press('سجّل المرتب (10,000 جنيه)');
    const dialog = within(await screen.findByRole('dialog', { name: 'سجّل حركة' }));
    expect(dialog.getByLabelText('المبلغ بالجنيه')).toHaveValue('10000');
    await userEvent.click(dialog.getByRole('button', { name: 'ضيف' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.calls('createMoneyEntry')[0]?.body).toEqual({ kind: 'salary', amount: 1_000_000, date: '2027-01-06', note: null, categoryId: null });
  });
});

describe('writing money down', () => {
  it('adds an expense and is ready for the next one', async () => {
    const { server } = await open({}, { createMoneyEntry: anEntry() });
    const amount = screen.getByLabelText('المبلغ بالجنيه');
    await userEvent.type(amount, '٩٩٫٥٠');
    await userEvent.selectOptions(screen.getByLabelText('القسم'), 'أكل وشرب');
    await userEvent.type(screen.getByLabelText('على إيه؟ (اختياري)'), ' عيش {Enter}');
    expect(await screen.findByText('اتسجلت')).toBeInTheDocument();
    expect(server.calls('createMoneyEntry')[0]?.body).toEqual({ kind: 'expense', amount: 9950, date: '2027-01-06', note: 'عيش', categoryId: food.id });
    expect(amount).toHaveValue('');
    expect(amount).toHaveFocus();
  });

  it('does not send a wrong amount', async () => {
    const { server } = await open();
    const amount = screen.getByLabelText('المبلغ بالجنيه');
    await userEvent.type(amount, '0{Enter}');
    expect(amount).toBeInvalid();
    expect(amount).toHaveAccessibleDescription(/اكتب مبلغ أكبر من صفر/);
    expect(amount).toHaveFocus();
    expect(server.calls('createMoneyEntry')).toHaveLength(0);
  });

  it('keeps what was written when saving fails', async () => {
    await open({}, { createMoneyEntry: refuse('INTERNAL') });
    await userEvent.type(screen.getByLabelText('المبلغ بالجنيه'), '20{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('حصلت مشكلة في السيرفر');
    expect(screen.getByLabelText('المبلغ بالجنيه')).toHaveValue('20');
  });

  it('sends money taken out of savings below zero, and only from there', async () => {
    const { server } = await open({}, { createMoneyEntry: anEntry() });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await press('وفّرت');
    await userEvent.click(screen.getByRole('checkbox', { name: /ده سحب/ }));
    await userEvent.type(screen.getByLabelText('المبلغ بالجنيه'), '20');
    // Changed their mind: this kind has no taking out.
    await press('دخل تاني');
    await userEvent.type(screen.getByLabelText('المبلغ بالجنيه'), '{Enter}');
    await waitFor(() => expect(server.calls('createMoneyEntry')[0]?.body).toMatchObject({ kind: 'income', amount: 2000 }));
    await press('وفّرت');
    await userEvent.click(await screen.findByRole('checkbox', { name: /ده سحب/, checked: false }));
    await userEvent.type(screen.getByLabelText('المبلغ بالجنيه'), '20{Enter}');
    await waitFor(() => expect(server.calls('createMoneyEntry')[1]?.body).toMatchObject({ kind: 'saving', amount: -2000 }));
  });

  it('corrects and deletes what was written before', async () => {
    const { server } = await open({ spent: 9950, entries: [anEntry()] }, { updateMoneyEntry: anEntry(), deleteMoneyEntry: undefined });
    await press('عدّل: عيش، 99.5 جنيه');
    const amount = within(await screen.findByRole('dialog', { name: 'عدّل الحركة' })).getByLabelText('المبلغ بالجنيه');
    expect(amount).toHaveValue('99.5');
    await userEvent.clear(amount);
    await userEvent.type(amount, '100{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.calls('updateMoneyEntry')[0]).toMatchObject({ params: { id: anId(10) }, body: { kind: 'expense', amount: 10_000, note: 'عيش', categoryId: food.id } });

    await press('عدّل: عيش، 99.5 جنيه');
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'امسح' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.calls('deleteMoneyEntry')[0]?.params).toEqual({ id: anId(10) });
  });
});
