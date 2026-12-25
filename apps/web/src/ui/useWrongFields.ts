import { useEffect, useRef, useState } from 'react';
import type { ApiFailure } from '@/lib/api';

/** Names of the fields that a failed `schema.safeParse` complains about. */
export const wrongIn = (error: { issues: { path: PropertyKey[] }[] }): string[] =>
  [...new Set(error.issues.map((issue) => String(issue.path[0])))];

/** Names of the fields that the server refused. Empty when the failure is not about a field. */
export const wrongFrom = (failure: ApiFailure): string[] => Object.keys(failure.fields);

/**
 * Which fields of a form are wrong. Put `form` on the `<form>`: each time `setWrong` is called,
 * focus moves to the first field that a `Field` shows with an error.
 */
export function useWrongFields() {
  const form = useRef<HTMLFormElement>(null);
  const [wrong, setWrong] = useState<string[]>([]);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [wrong]);
  return { form, wrong, setWrong };
}
