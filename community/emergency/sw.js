// Only here so phones can show alerts from the monitor page while it is open.
// It caches nothing: every check goes to VicEmergency fresh.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.includes('/community/emergency/'));
    return open ? open.focus() : self.clients.openWindow('./');
  }));
});
