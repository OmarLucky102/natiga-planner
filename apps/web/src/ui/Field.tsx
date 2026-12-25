import clsx from 'clsx';
import { CircleAlert } from 'lucide-react';
import { type ComponentProps, createContext, type ReactNode, useContext, useId } from 'react';

const FieldContext = createContext<{ id: string; describedBy?: string; invalid: boolean } | null>(null);

/** Ties the control inside a `Field` to its label, hint and error. */
function useField() {
  const field = useContext(FieldContext);
  return field
    ? { id: field.id, 'aria-describedby': field.describedBy, 'aria-invalid': field.invalid || undefined }
    : {};
}

interface FieldProps {
  label: string;
  hint?: ReactNode;
  /** What is wrong and how to fix it. Marks the control as invalid. */
  error?: string;
  className?: string;
  /** One `Input`, `Textarea`, `Select`, `PasswordInput` or `TimeZoneSelect`. */
  children: ReactNode;
}

export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId();
  const describedBy = clsx(error && `${id}-error`, hint && `${id}-hint`) || undefined;
  return (
    <div className={clsx('grid gap-1', className)}>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <FieldContext value={{ id, describedBy, invalid: Boolean(error) }}>{children}</FieldContext>
      {error && (
        <p id={`${id}-error`} className="flex items-start gap-1.5 text-sm font-medium">
          <CircleAlert aria-hidden className="mt-1 size-4 shrink-0" />
          {error}
        </p>
      )}
      {hint && <p id={`${id}-hint`} className="text-sm text-soft">{hint}</p>}
    </div>
  );
}

// 16px text on phones: iOS zooms the page into smaller fields.
const control =
  'w-full min-w-0 rounded-control border border-line-strong bg-sheet px-3 text-base text-ink placeholder:text-soft md:text-[0.9375rem] ' +
  'aria-invalid:border-2 aria-invalid:border-ink disabled:opacity-50';

const LEFT_TO_RIGHT = new Set(['email', 'password', 'url']);
const FOLLOWS_TEXT = new Set(['text', 'search']);
/** An empty field starts from the page's side (styles.css), which CSS can only tell by its placeholder. */
const EMPTY = ' ';

export function Input({ className, type = 'text', ...rest }: ComponentProps<'input'>) {
  const dir = LEFT_TO_RIGHT.has(type) ? 'ltr' : FOLLOWS_TEXT.has(type) ? 'auto' : undefined;
  return <input type={type} dir={dir} placeholder={dir === 'auto' ? EMPTY : undefined} className={clsx(control, 'h-11', className)} {...useField()} {...rest} />;
}

export function Textarea({ className, rows = 4, ...rest }: ComponentProps<'textarea'>) {
  return <textarea rows={rows} dir="auto" placeholder={EMPTY} className={clsx(control, 'py-2', className)} {...useField()} {...rest} />;
}

export function Select({ className, ...rest }: ComponentProps<'select'>) {
  return <select className={clsx(control, 'h-11', className)} {...useField()} {...rest} />;
}
