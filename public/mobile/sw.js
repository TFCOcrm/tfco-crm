const CACHE_NAME = 'tfco-mobile-v1.0.5';
const SHELL = ['/mobile/', '/mobile/index.html', '/mobile/mobile.css', '/mobile/jsqr.min.js', '/mobile/mobile.js', '/mobile/manifest.json', '/logo.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  // Never cache authenticated API calls or attendance photos!
  if (e.request.url.includes('/api/')) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
