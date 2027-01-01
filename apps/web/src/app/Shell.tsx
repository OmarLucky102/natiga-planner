import clsx from 'clsx';
import { CalendarCheck, CalendarRange, Folder, Grid3x3, Search, Settings, Wallet } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { NavLink, Outlet, ScrollRestoration, useLocation, useMatches, useNavigate } from 'react-router';
import { useText } from '@/i18n';
import { fadeIn } from '@/lib/motion';
import { followNotices, keepDevice } from '@/lib/notices';
import { prepareSounds } from '@/lib/sounds';
import { RunningNow } from './RunningNow';
import { Logo } from '@/ui/Logo';

const PLACES = [
  { to: '/', name: 'today', icon: CalendarCheck },
  { to: '/week', name: 'week', icon: CalendarRange },
  { to: '/year', name: 'year', icon: Grid3x3 },
  { to: '/projects', name: 'projects', icon: Folder },
  { to: '/money', name: 'money', icon: Wallet },
] as const;

/** Beside the places, on every size of screen. */
const TOOLS = [
  { to: '/search', name: 'search', icon: Search },
  { to: '/settings', name: 'settings', icon: Settings },
] as const;

/** What stays around every screen: one header, whose places move to a bar at the bottom on phones. */
export function Shell() {
  const { t } = useText();
  const main = useRef<HTMLElement>(null);
  useFocusOnNewScreen(main);
  useSoftChange(main);
  useEffect(prepareSounds, []);
  const navigate = useNavigate();
  useEffect(() => { void keepDevice(); }, []);
  useEffect(() => followNotices((path) => void navigate(path)), [navigate]);

  return (
    <>
      {/* The margin of the page, on the side where writing starts. */}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 mx-auto max-w-[84rem]">
        <div className="absolute inset-y-0 start-3 w-px bg-margin md:start-6" />
      </div>
      <a
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          main.current?.focus();
        }}
        className="fixed start-3 top-2 z-30 -translate-y-20 rounded-control bg-pen-fill px-4 py-2 text-on-pen focus:translate-y-0"
      >
        {t('nav.skip')}
      </a>
      <header className="relative">
        <div className="page-frame flex h-14 items-center gap-2 md:h-18 md:gap-6">
          <Logo />
          <nav
            aria-label={t('nav.label')}
            className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-sheet pb-[env(safe-area-inset-bottom)] md:static md:border-0 md:bg-transparent md:pb-0"
          >
            <ul className="grid grid-cols-5 md:flex">
              {PLACES.map(({ to, name, icon: Icon }) => (
                <li key={to}>
                  <NavLink to={to} end={to === '/'} className={placeStyle}>
                    {({ isActive }) => (
                      <>
                        <Icon aria-hidden className="size-5 md:hidden" />
                        {t(`nav.${name}`)}
                        {/* A stroke of the pen under the open one, a little curved. It slides to the next. */}
                        {isActive && <span aria-hidden className="absolute inset-x-3 bottom-0.5 hidden h-2 rounded-[50%] border-b-2 border-pen [view-transition-name:place] md:block" />}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ms-auto flex min-w-0 items-center gap-4">
            <RunningNow />
            {/* The last icon, not its button, ends where the cards end. */}
            <div className="-me-3 flex shrink-0">
              {TOOLS.map(({ to, name, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  aria-label={t(`nav.${name}`)}
                  title={t(`nav.${name}`)}
                  className={({ isActive }) =>
                    clsx('inline-flex size-11 items-center justify-center rounded-control transition-colors hover:bg-sunk', isActive ? 'text-pen' : 'text-soft')
                  }
                >
                  <Icon aria-hidden className="size-5" />
                </NavLink>
              ))}
            </div>
          </div>
        </div>
      </header>
      {/* On phones the end can be scrolled clear of the bottom bar, the running task and a notice. */}
      <main
        ref={main}
        id="main"
        tabIndex={-1}
        className="page-frame pt-3 pb-[calc(8.5rem+env(safe-area-inset-bottom))] outline-none md:pt-6 md:pb-16 [body:has([data-running-now])_&]:max-md:pb-[calc(12rem+env(safe-area-inset-bottom))]"
      >
        <Outlet />
      </main>
      <ScrollRestoration />
    </>
  );
}

const placeStyle = ({ isActive }: { isActive: boolean }) =>
  clsx(
    'relative flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium -outline-offset-2 transition-colors md:h-11 md:px-3 md:text-base',
    isActive
      ? 'font-bold text-pen'
      : 'text-soft hover:text-ink md:text-ink md:hover:text-pen',
  );

/** For browsers that cannot turn one screen into the next by themselves (`softRouter`): the new one fades in. */
function useSoftChange(main: React.RefObject<HTMLElement | null>) {
  const screen = useMatches().at(-1)?.id;
  const { pathname } = useLocation();
  const shown = useRef({ screen, pathname });
  useLayoutEffect(() => {
    const before = shown.current;
    if (before.pathname === pathname) return;
    shown.current = { screen, pathname };
    if (!('startViewTransition' in document)) fadeIn(main.current, before.screen === screen ? 0.6 : 0.15);
  }, [screen, pathname, main]);
}

/**
 * Moves focus into a newly opened screen, so a keyboard or a screen reader continues there. Another week or
 * year is still the same screen, and a screen that focuses something itself is left alone.
 */
function useFocusOnNewScreen(main: React.RefObject<HTMLElement | null>) {
  const screen = useMatches().at(-1)?.id;
  const shown = useRef(screen);
  useEffect(() => {
    if (shown.current === screen) return;
    shown.current = screen;
    if (!main.current?.contains(document.activeElement)) main.current?.focus({ preventScroll: true });
  }, [screen, main]);
}
