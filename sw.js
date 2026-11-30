const RELEASE = '1.2.6';
const CACHE_PREFIX = 'noname-public-shell-';
const CACHE_NAME = CACHE_PREFIX + RELEASE;
const SHELL = './index.html';
const INTEGRITY = {"./index.html":"92ceadf570be2da65ac11ff153b42353265a2b2e491d7ca538930acf9227752f","./npr-engine.js?v=1.2.6":"0a09ee51102f10196d2f85ba6f5eb94133d499c34e474d7376c1562f59d362a0","./npr-ui.js?v=1.2.6":"d3bee92db8f21b40d5701fe4321534add394487acf0d53677641fcb073560b7a","./npr.css?v=1.2.6":"7d1e61820d978a28deac50699ae2720eddb6a123e8cb503fe7dd2b3914297fa0"};
const STATIC = ['./manifest.webmanifest', './icons/noname-mark.png', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-512-maskable.png'];
const urls = new Map([...Object.keys(INTEGRITY), ...STATIC].map(path => [new URL(path, self.registration.scope).href, path]));

async function installShell() {
  const entries = [];
  for (const path of [...Object.keys(INTEGRITY), ...STATIC]) {
    const url = new URL(path, self.registration.scope).href;
    const response = await fetch(url, { cache: 'reload' });
    if (!response.ok || response.redirected) throw new Error('Shell unavailable: ' + path);
    const content = await response.arrayBuffer();
    if (INTEGRITY[path]) {
      const digest = await crypto.subtle.digest('SHA-256', content);
      const fingerprint = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
      if (fingerprint !== INTEGRITY[path]) throw new Error('Unexpected shell version: ' + path);
    }
    entries.push([url, new Response(content, { headers: { 'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream' } })]);
  }
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(entries.map(([url, response]) => cache.put(url, response)));
}

self.addEventListener('install', event => event.waitUntil(installShell()));

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  const scope = new URL(self.registration.scope);
  const indexURL = new URL(SHELL, scope);
  const shell = url.pathname === scope.pathname || url.pathname === indexURL.pathname;
  const navigation = shell && request.mode === 'navigate';
  const asset = urls.has(url.href);
  if (!navigation && !asset) return;
  event.respondWith(caches.open(CACHE_NAME).then(cache => cache.match(navigation ? indexURL.href : url.href))
    .then(response => response || new Response('NoName · Перезагрузите страницу для обновления.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=UTF-8' },
    })));
});
