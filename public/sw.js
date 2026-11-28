/* SOUQNA service worker: app-shell cache + offline fallback.
   API calls and Supabase traffic always go to the network. */
const VERSION = 'souqna-v2';
const SHELL = ['/', '/index.html', '/offline.html', '/manifest.webmanifest', '/pwa/icon-192.png', '/pwa/icon-512.png', '/pwa/favicon-64.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;
  // Only handle same-origin requests; cross-origin traffic (R2 media,
  // fonts, push services) goes straight to the network.
  if (url.origin !== self.location.origin) return;
  // Never cache API, auth, or realtime traffic.
  if (url.pathname.startsWith('/api/') || url.hostname.includes('supabase') || url.hostname.includes('payunit')) return;

  // Navigations: network first, fall back to cache, then offline page.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((cache) => cache.put('/index.html', copy));
          return res;
        })
        .catch(() => caches.match(event.request).then((hit) => hit || caches.match('/index.html')).then((hit) => hit || caches.match('/offline.html')))
    );
    return;
  }

  // Static assets: stale-while-revalidate.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fresh = fetch(event.request)
        .then((res) => {
          if (res.ok && (url.origin === self.location.origin || url.hostname.includes('gstatic') || url.hostname.includes('googleapis'))) {
            const copy = res.clone();
            caches.open(VERSION).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fresh;
    })
  );
});

/* Web Push: show incoming notifications and focus the app on click. */
self.addEventListener('push', (event) => {
  let data = { title: 'SOUQNA', body: '', data: {} };
  try {
    if (event.data) data = Object.assign(data, event.data.json());
  } catch (err) { /* keep defaults */ }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/pwa/icon-192.png',
      badge: '/pwa/favicon-64.png',
      dir: 'rtl',
      lang: 'ar',
      data: data.data || {},
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(target);
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    })
  );
});
