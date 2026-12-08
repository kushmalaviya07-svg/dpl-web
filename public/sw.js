/* DPL 046: deliberately never cache application pages, scripts, scores or API data. */
const CACHE = 'dpl-pwa-shell-046-v1';
const OFFLINE = '/pwa/offline.html';
const ASSETS = [OFFLINE, '/pwa/icon-192.png', '/pwa/icon-512.png', '/pwa/maskable-512.png', '/pwa/apple-touch-icon.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('dpl-pwa-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (ASSETS.includes(url.pathname) && !url.search) {
    event.respondWith(fetch(req).catch(async () => (await caches.open(CACHE)).match(req)).then(response => response || Response.error()));
    return;
  }
  if (req.mode !== 'navigate' || /^\/(admin|overlay)(\/|$)/.test(url.pathname) || /^\/auction\/projector\/?$/.test(url.pathname)) return;
  event.respondWith(fetch(req).catch(async () => (await caches.open(CACHE)).match(OFFLINE)).then(response => response || Response.error()));
});
