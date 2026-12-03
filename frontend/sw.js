// Service worker za ŠD Sveti Anton.
// Strani in slike vedno najprej poskusi naložiti s spleta (da so spremembe takoj vidne),
// shranjena kopija se uporabi samo, ko ni povezave. Klicev na strežnik (prijave) ne shranjuje.
const CACHE = 'sdsa-v4';
const SHELL = ['/', '/index.html', '/config.js', '/logo.png', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/manifest.webmanifest'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // backend (Render) in pisave gredo mimo

  e.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then(hit => hit || (req.mode === 'navigate' ? caches.match('/') : undefined))
          .then(hit => hit || new Response('Ni povezave', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))
      )
  );
});

// ---------------------------------------------------------------- obvestila (Web Push)
self.addEventListener('push', e => {
  let d = {};
  try{ d = e.data ? e.data.json() : {}; }catch(err){ d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'ŠD Sveti Anton', {
    body: d.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: d.tag || 'sdsa',
    data: { url: d.url || '/' }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      const c = list.find(w => new URL(w.url).origin === self.location.origin);
      if(c){
        c.postMessage({ type: 'open', url });
        return c.focus().then(w => (w || c).navigate ? (w || c).navigate(url).catch(() => {}) : null).catch(() => {});
      }
      return self.clients.openWindow(url);
    })
  );
});
