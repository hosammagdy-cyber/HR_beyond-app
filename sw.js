const CACHE_NAME = 'maxhrm-shell-v4.41';
const SHELL_ASSETS = ['./', './index.html', './manifest.webmanifest', './config.js', './hxm-bridge.jpg', './xlsx.full.min.js'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL_ASSETS))
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never cache live Supabase data or version.json
  if (url.hostname.includes('supabase.co') || url.pathname.endsWith('/version.json')) {
    return;
  }

  // Network-first for HTML navigations
  if (req.mode === 'navigate' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(req).then(res => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then(c => c.put(req, copy)).catch(() => {});
        return res;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Cache-first for static app shell
  event.respondWith(
    caches.match(req).then(cached => cached || fetch(req))
  );
});
