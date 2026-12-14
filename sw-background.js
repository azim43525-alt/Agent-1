// Background Service Worker extension for My AI Agent PWA
// Handles notification clicks and persistent background alert notifications when minimized.

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'SHOW_AGENT_NOTIFICATION') return;

  const title = data.title || 'My AI Agent';
  const body = data.body || '';
  const tag = data.tag || 'my-ai-agent-alert';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      renotify: true,
      requireInteraction: Boolean(data.requireInteraction),
      data: {url: data.url || '/'},
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({type: 'window', includeUncontrolled: true}).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
