/* DPL 047: update immediately; never cache app routes, authentication or API data. */
const CACHE = 'dpl-pwa-shell-047-v1';
const OFFLINE = '/pwa/offline.html';
const ASSETS = [OFFLINE, '/pwa/icon-192.png', '/pwa/icon-512.png', '/pwa/maskable-512.png', '/pwa/apple-touch-icon.png'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith('dpl-pwa-shell-') && key !== CACHE)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  if (event.data?.type === 'DPL_SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);

  // Cross-origin Supabase calls are never intercepted. Keep same-origin API
  // routes network-only too, in case the API is later proxied through this host.
  if (/\/(auth\/v1|rest\/v1|storage\/v1|functions\/v1)(\/|$)/.test(url.pathname)) return;
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  if (ASSETS.includes(url.pathname) && !url.search) {
    event.respondWith(
      fetch(req, { cache: 'no-store' }).catch(async () =>
        (await caches.open(CACHE)).match(req)
      ).then(response => response || Response.error())
    );
    return;
  }

  // Always request the current app shell. If offline, show the simple offline page.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-store' }).catch(async () =>
        (await caches.open(CACHE)).match(OFFLINE)
      ).then(response => response || Response.error())
    );
  }
});
