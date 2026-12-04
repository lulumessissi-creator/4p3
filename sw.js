importScripts('./core.js');

const SHELL_CACHE = 'habitudes-shell-v2';
const SHELL = ['./', './index.html', './app.js', './core.js', './style.css', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './assets/4p3.jpg', './assets/4p3-avatar.jpg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL_CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if (k.startsWith('habitudes-shell-') && k !== SHELL_CACHE) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

// Réseau d'abord (pour recevoir les mises à jour), cache si hors ligne.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(e.request);
      if (res.ok) (await caches.open(SHELL_CACHE)).put(e.request, res.clone());
      return res;
    } catch (err) {
      return (await caches.match(e.request, { ignoreSearch: true })) || caches.match('./index.html');
    }
  })());
});

function show(n) {
  return self.registration.showNotification(n.title, {
    body: n.body,
    tag: n.tag,
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    data: { url: n.recap ? `./?week=${n.recap}` : './' },
  });
}

// Synchro périodique (PWA installée sur Chrome / Android) : vérifie les rappels même app fermée.
self.addEventListener('periodicsync', e => {
  if (e.tag === 'reminders') e.waitUntil(runReminderCheck(show));
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'notify') e.waitUntil(show(e.data.notification));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data && e.notification.data.url || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if ('focus' in c) { await c.focus(); if ('navigate' in c) c.navigate(url); return; }
    }
    await self.clients.openWindow(url);
  })());
});
