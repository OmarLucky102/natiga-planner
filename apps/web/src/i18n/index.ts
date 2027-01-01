import type { Locale } from '@life/contract';
import i18next, { type TOptions } from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import { ar } from './ar';
import { en } from './en';

export const NAMESPACES = ['common', 'account', 'today', 'week', 'year', 'projects', 'task', 'money', 'labels', 'search', 'sheet', 'brain'] as const;

export function currentLocale(): Locale {
  return document.documentElement.lang === 'en' ? 'en' : 'ar';
}

void i18next.use(initReactI18next).init({
  resources: { ar, en },
  lng: currentLocale(),
  fallbackLng: false,
  ns: NAMESPACES,
  defaultNS: 'common',
  interpolation: { escapeValue: false },
  returnNull: false,
});

/** Switches the language, the page direction and the saved choice together. */
export function setLocale(locale: Locale): void {
  const root = document.documentElement;
  root.lang = locale;
  root.dir = locale === 'ar' ? 'rtl' : 'ltr';
  try {
    localStorage.setItem('locale', locale);
  } catch {
    /* Storage can be blocked; the account keeps the choice as well. */
  }
  if (i18next.language !== locale) void i18next.changeLanguage(locale);
  document.title = i18next.t('appName', { lng: locale });
}

/** `const { t, locale } = useText('week')`, then `t('title')`, or `t('common:save')` from another file. */
export function useText(namespace: (typeof NAMESPACES)[number] = 'common') {
  const { t, i18n } = useTranslation(namespace);
  return { t: t as unknown as (key: string, options?: TOptions) => string, locale: (i18n.language === 'en' ? 'en' : 'ar') as Locale };
}
