self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'OFS-PAD notification', body: event.data?.text() || 'You have a new update.' };
  }

  const title = data.title || 'OFS-PAD notification';
  const options = {
    body: data.body || 'You have a new update in OFS-PAD.',
    icon: '/ofs-pad-192.png',
    badge: '/ofs-pad-32.png',
    data: { href: data.href || '/student' },
    tag: data.tag || 'ofs-pad-notification',
    renotify: true,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const href = event.notification.data?.href || '/student';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const existing = windows.find((client) => 'focus' in client);
      if (existing) {
        existing.navigate(new URL(href, self.location.origin).href);
        return existing.focus();
      }
      return clients.openWindow(new URL(href, self.location.origin).href);
    })
  );
});
