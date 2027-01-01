// Shows the notices that the server sends, also while the app is closed. It keeps nothing and answers no requests:
// the app itself still comes from the network. What arrives is `Notice` in packages/contract/src/notices.ts.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let notice = {};
  try {
    notice = event.data ? event.data.json() : {};
  } catch {
    /* Something has to be shown in any case: a browser takes the permission away from a page that stays silent. */
  }
  const lang = notice.lang === 'en' ? 'en' : 'ar';
  event.waitUntil(
    self.registration.showNotification(notice.title || 'نتيجة', {
      body: notice.body || '',
      tag: notice.tag,
      renotify: Boolean(notice.tag),
      lang,
      dir: lang === 'ar' ? 'rtl' : 'ltr',
      icon: '/icon-192.png',
      data: { url: notice.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin);
  // Only ever a screen of this app.
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window' });
      if (!open) return self.clients.openWindow(url.href);
      await open.focus();
      // The app changes the screen itself, so that nothing being written is lost by loading it again.
      open.postMessage({ open: url.pathname + url.search });
    })(),
  );
});
