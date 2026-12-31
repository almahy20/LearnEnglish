/* معالج إشعارات الخلفية — بيتحمّل جوه الـservice worker المولّد (workbox importScripts).
   مسؤول عن استقبال رسائل Web Push وإظهارها كإشعار نظام حتى لو التطبيق مقفول. */

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_e) {
    data = { body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'Learn English';
  const options = {
    body: data.body || '',
    icon: './icon.svg',
    badge: './icon.svg',
    dir: 'rtl',
    lang: 'ar',
    tag: data.tag || ('le-' + Date.now()),
    renotify: false,
    data: { url: data.url || './' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || './';

  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of all) {
        if ('focus' in client) {
          try {
            await client.focus();
            return;
          } catch (_e) {
            /* كمّل للخيار اللي بعده */
          }
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(target);
    })()
  );
});
