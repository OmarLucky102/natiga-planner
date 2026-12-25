import i18next from 'i18next';
import { ApiFailure } from '@/lib/api';

/** What went wrong and what to do about it, in the current language. Takes anything a request can throw. */
export function errorText(failure: unknown): string {
  return i18next.t(`common:errors.${failure instanceof ApiFailure ? failure.code : 'INTERNAL'}`);
}
