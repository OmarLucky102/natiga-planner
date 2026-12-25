import type { ReactNode } from 'react';
import { setLocale, useText } from '@/i18n';
import { Button } from '@/ui/Button';
import { PageTitle } from '@/ui/PageTitle';
import { Sheet } from '@/ui/Sheet';
import { Logo } from '@/ui/Logo';

/** The page around the two forms that work without being signed in. */
export function SignInFrame({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  const { t, locale } = useText();
  const other = locale === 'ar' ? 'en' : 'ar';
  return (
    <main className="mx-auto max-w-md px-3 pt-4 pb-10 sm:pt-16">
      <div className="mb-8 flex items-center justify-between px-1">
        <Logo />
        <Button size="sm" lang={other} onClick={() => setLocale(other)}>{t('otherLanguage')}</Button>
      </div>
      <PageTitle title={title} />
      {intro && <p className="mb-4 px-1 text-soft">{intro}</p>}
      <Sheet>{children}</Sheet>
    </main>
  );
}
