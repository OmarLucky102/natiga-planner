import type { createBrowserRouter } from 'react-router';

type Router = ReturnType<typeof createBrowserRouter>;

/**
 * Every link and every `navigate` to another address turns the old screen into the new one, where the browser can
 * (`::view-transition` in styles.css), without each of them having to ask for it. What only changes the query, as the
 * day chosen in the year does, stays immediate: there the screen moves its own parts.
 */
export function softRouter(router: Router): Router {
  const navigate = router.navigate.bind(router) as (to: unknown, options?: object) => Promise<void>;
  router.navigate = ((to: unknown, options?: { viewTransition?: boolean }) => {
    if (typeof to === 'number') return navigate(to);
    const path = typeof to === 'string' ? to.split(/[?#]/, 1)[0] : (to as { pathname?: string } | null)?.pathname;
    return navigate(to, { ...options, viewTransition: options?.viewTransition ?? Boolean(path && path !== location.pathname) });
  }) as Router['navigate'];
  return router;
}
