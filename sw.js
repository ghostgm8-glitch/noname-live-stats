const CACHE_NAME = 'noname-public-shell-v146-rating-npr11';
const SHELL = ['./', './index.html', './npr-engine.js', './npr-ui.js', './npr.css', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-512-maskable.png'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);

  // Do not intercept Supabase, login, REST, or any cross-origin requests.
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // HTML: network first, cached shell as offline fallback.
  if (request.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/')) {
    event.respondWith(
      fetch(request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put('./index.html', './npr-engine.js', './npr-ui.js', './npr.css', copy));
        }
        return response;
      }).catch(() => caches.match('./index.html').then(cached => cached || caches.match('./')))
    );
    return;
  }

  // Only static shell assets are cached. API data is always fetched live.
  if (url.pathname.includes('/icons/') || url.pathname.endsWith('/manifest.webmanifest') || /\/npr-(engine|ui)\.js$|\/npr\.css$/.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      }))
    );
  }
});
