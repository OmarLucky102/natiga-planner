import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ERROR_CODES } from '@life/contract';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Trash } from 'lucide-react';
import { type FormEvent, type ReactNode, useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import '@/app/testing';
import { setLocale } from '@/i18n';
import { ApiFailure } from '@/lib/api';
import { Button } from './Button';
import { ConfirmDialog } from './ConfirmDialog';
import { Dialog } from './Dialog';
import { errorText } from './errorText';
import { Field, Input } from './Field';
import { IconButton } from './IconButton';
import { Menu, MenuItem } from './Menu';
import { PasswordInput } from './PasswordInput';
import { ToastProvider, useToast } from './Toasts';

describe('Button', () => {
  it('does nothing while busy, not even through Enter in the form, and keeps the focus', async () => {
    const submit = vi.fn((event: FormEvent) => event.preventDefault());
    const form = (busy: boolean) => <form onSubmit={submit}><input aria-label="name" /><Button type="submit" busy={busy}>Save</Button></form>;
    const { rerender } = render(form(false));
    const button = screen.getByRole('button', { name: 'Save' });
    await userEvent.click(button);
    expect(submit).toHaveBeenCalledTimes(1);

    rerender(form(true));
    expect(button).toHaveFocus();
    await userEvent.click(button);
    await userEvent.type(screen.getByLabelText('name'), 'x{Enter}');
    expect(submit).toHaveBeenCalledTimes(1);
  });
});

describe('Field', () => {
  it('reads the error before the hint, and marks the control', () => {
    const { rerender } = render(<Field label="Email" hint="For signing in"><Input type="email" /></Field>);
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAccessibleDescription('For signing in');
    expect(input).toBeValid();
    rerender(<Field label="Email" hint="For signing in" error="Write a full address"><Input type="email" /></Field>);
    expect(input).toHaveAccessibleDescription('Write a full address For signing in');
    expect(input).toBeInvalid();
  });

  it('follows the direction of what is written, except in addresses and passwords', () => {
    render(<><Input aria-label="title" /><Input aria-label="email" type="email" /><Input aria-label="day" type="date" /></>);
    expect(screen.getByLabelText('title')).toHaveAttribute('dir', 'auto');
    expect(screen.getByLabelText('email')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByLabelText('day')).not.toHaveAttribute('dir');
  });

  it('can show the password that was typed', async () => {
    render(<Field label="Password"><PasswordInput /></Field>);
    const input = screen.getByLabelText('Password');
    expect(input).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'اظهر الباسورد' }));
    expect(input).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByRole('button', { name: 'اخفي الباسورد' }));
    expect(input).toHaveAttribute('type', 'password');
  });
});

describe('a dialog opened from a menu', () => {
  function Row({ onConfirm }: { onConfirm: () => void }) {
    const trigger = useRef<HTMLButtonElement>(null);
    const [asking, setAsking] = useState(false);
    return (
      <>
        <Menu trigger={<IconButton ref={trigger} icon={Trash} label="Options" />}>
          <MenuItem onSelect={() => setAsking(true)}>Delete</MenuItem>
        </Menu>
        <ConfirmDialog
          open={asking} onOpenChange={setAsking} title="Delete it?" text="For good." confirmLabel="Delete it" onConfirm={onConfirm}
          returnFocus={trigger}
        />
      </>
    );
  }

  it('works by keyboard alone and gives the focus back', async () => {
    const confirm = vi.fn();
    render(<Row onConfirm={confirm} />);
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Delete it?' });
    expect(dialog).toHaveAccessibleDescription('For good.');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(screen.getByRole('button', { name: 'Delete it' })).not.toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Options' })).toHaveFocus();
    expect(document.body.style.pointerEvents).not.toBe('none');
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe('a dialog opened from a button', () => {
  const field = <><input type="radio" aria-label="kind" /><input aria-label="name" /></>;

  it.each([
    ['toggled', (open: boolean, set: (open: boolean) => void) => <Dialog open={open} onOpenChange={set} title="New">{field}</Dialog>],
    ['mounted open', (open: boolean, set: (open: boolean) => void) => open && <Dialog open onOpenChange={set} title="New">{field}</Dialog>],
    ['with a field that takes the focus itself', (open: boolean, set: (open: boolean) => void) =>
      open && <Dialog open onOpenChange={set} title="New"><input autoFocus aria-label="name" /></Dialog>],
  ])('begins in its first field and gives the focus back: %s', async (_how, dialog) => {
    function Screen() {
      const [open, setOpen] = useState(false);
      return <><button type="button" onClick={() => setOpen(true)}>New</button>{dialog(open, setOpen)}</>;
    }
    render(<Screen />);
    await userEvent.click(screen.getByRole('button', { name: 'New' }));
    await userEvent.keyboard('two words');
    expect(screen.getByLabelText('name')).toHaveValue('two words');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'New' })).toHaveFocus());
  });

  it('without a field does not begin on Close', async () => {
    render(<ConfirmDialog open onOpenChange={() => {}} title="Delete it?" text="For good." confirmLabel="Delete it" onConfirm={() => {}} />);
    expect(await screen.findByRole('dialog')).toHaveFocus();
  });
});

describe('toasts', () => {
  const client = new QueryClient();
  const Toasting = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}><ToastProvider>{children}</ToastProvider></QueryClientProvider>
  );
  function Asker({ undo }: { undo?: () => void }) {
    const toast = useToast();
    const count = useRef(0);
    return (
      <button type="button" onClick={() => toast({ text: `Finished ${++count.current}`, action: undo && { label: 'Undo', run: undo } })}>
        Finish
      </button>
    );
  }
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const show = (undo?: () => void) => {
    vi.useFakeTimers();
    render(<Toasting><Asker undo={undo} /></Toasting>);
    fireEvent.click(screen.getByText('Finish'));
  };

  it('go away by themselves after about six seconds', () => {
    show();
    wait(5500);
    expect(screen.getByText('Finished 1')).toBeInTheDocument();
    wait(1000);
    expect(screen.queryByText('Finished 1')).not.toBeInTheDocument();
  });

  it('leave more time for what can be undone', () => {
    show(() => {});
    wait(19_500);
    expect(screen.getByText('Finished 1')).toBeInTheDocument();
    wait(1000);
    expect(screen.queryByText('Finished 1')).not.toBeInTheDocument();
  });

  it('stay while the pointer or the focus is on them', () => {
    show(() => {});
    const text = screen.getByText('Finished 1');
    fireEvent.mouseEnter(text);
    wait(30_000);
    act(() => screen.getByText('Undo').focus());
    fireEvent.mouseLeave(text);
    wait(30_000);
    expect(text).toBeInTheDocument();
    act(() => screen.getByText('Undo').blur());
    wait(20_500);
    expect(text).not.toBeInTheDocument();
  });

  it('run the undo once and leave', () => {
    const undo = vi.fn();
    show(undo);
    fireEvent.click(screen.getByText('Undo'));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Finished 1')).not.toBeInTheDocument();
  });

  it('undo the newest with Ctrl+Z, also on an Arabic keyboard', () => {
    const undo = vi.fn();
    show(undo);
    fireEvent.click(screen.getByText('Finish'));
    expect(screen.getAllByRole('button', { name: 'Undo' })[0]).toHaveAttribute('aria-keyshortcuts', 'Control+Z');
    expect(fireEvent.keyDown(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true })).toBe(false);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Finished 2')).not.toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'ئ', code: 'KeyZ', ctrlKey: true });
    expect(undo).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(undo).toHaveBeenCalledTimes(2);
  });

  it('do not let Ctrl+Z undo an older thing while the last one is under way', () => {
    const undo = vi.fn();
    show(undo);
    const busy = vi.spyOn(client, 'isMutating').mockReturnValue(1);
    fireEvent.keyDown(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(undo).not.toHaveBeenCalled();
    busy.mockRestore();
    fireEvent.keyDown(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('leave Ctrl+Z alone while typing, behind a dialog, and for redo', () => {
    const undo = vi.fn();
    vi.useFakeTimers();
    const page = (open: boolean) => (
      <Toasting><Asker undo={undo} /><input /><Dialog open={open} onOpenChange={() => {}} title="Open">text</Dialog></Toasting>
    );
    const { rerender } = render(page(false));
    fireEvent.click(screen.getByText('Finish'));
    const press = (target: Element, more = {}) => fireEvent.keyDown(target, { key: 'z', code: 'KeyZ', ctrlKey: true, ...more });
    press(screen.getByRole('textbox'));
    press(document.body, { shiftKey: true });
    rerender(page(true));
    press(screen.getByRole('dialog'));
    press(document.body);
    expect(undo).not.toHaveBeenCalled();
    rerender(page(false));
    press(document.body);
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('are announced politely, and only the last three stay on screen', () => {
    show();
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByText('Finish'));
    const list = screen.getByRole('list', { name: 'تنبيهات' });
    expect(list).toHaveAttribute('aria-live', 'polite');
    expect([...list.children].map((row) => row.textContent)).toEqual(['Finished 3', 'Finished 4', 'Finished 5']);
  });
});

describe('errorText', () => {
  it('has its own words for every failure in both languages', () => {
    for (const locale of ['ar', 'en'] as const) {
      setLocale(locale);
      const texts = [...ERROR_CODES, 'OFFLINE' as const].map((code) => errorText(new ApiFailure(code, 'server words')));
      expect(texts.filter((text) => text.includes('errors.') || text.includes('server words'))).toEqual([]);
      expect(new Set(texts).size).toBe(texts.length);
    }
  });
  it('does not show what a crash said', () => {
    expect(errorText(new TypeError('x is undefined'))).toBe(errorText(new ApiFailure('INTERNAL', '')));
  });
});
