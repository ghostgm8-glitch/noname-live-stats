const RELEASE = '3.1.0-candidate.6';
const CACHE_PREFIX = 'noname-public-shell-';
const CACHE_NAME = CACHE_PREFIX + RELEASE;
const SHELL = './index.html';
const INTEGRITY = {"./index.html":"19aba11632e78616175dce5002761e58b769f2429fd995066789bb7a037dbea5","./npr-engine.js?v=3.1.0-candidate.6":"ab746ab9f929f0df881acd94f2afa6ec580a5cae65c7a41b449c099fd1479cc1","./npr-ui.js?v=3.1.0-candidate.6":"2fe0624a16ffb99a85a0a2b4e1614590ed40f13cdbcd308ae7876eb93dfed25e","./npr.css?v=3.1.0-candidate.6":"3441388c706f5ba0f22dc695a4d62bd9147f5ad6776313561d6bfa5bed26318b","./highlights-ui.js?v=3.1.0-candidate.6":"fa6da1a517b91a9ee0be99e24efc7f1c304361daa3969eb5f28c861e2e38fdaa","./highlights.css?v=3.1.0-candidate.6":"ee27e4d7dd03e783beb5ad6fee64ba1a64129add1be5eb0f5eb690758cf20405","./club-account.js?v=3.1.0-candidate.6":"da49e41272230c7645b68da062d18f70f51b701e0e0e6708a6db9816b1c6e3d5","./club-account.css?v=3.1.0-candidate.6":"ef0f4a6d86ab0bc5fe3a4e674610dcf3e0676d57683f18be0336ff422d04ce42","./club-web-push.js?v=3.1.0-candidate.6":"1aba0e19deeeb0d7c603b01ecc741132cfd8a37a65744cbd2ffe1c70015d767f","./pwa-install.js?v=3.1.0-candidate.6":"e27cbc0e197d8df6ee4e3340e70a413153578d6d3f65cb934e52e64d9844dc88"};
const STATIC = ['./manifest.webmanifest', './icons/noname-mark.png', './icons/icon-192.png', './icons/icon-512.png',
  './icons/icon-512-maskable.png','./icons/apple-touch-icon.png','./icons/favicon.png','./icons/notification-badge.png'];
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

const noticeIds=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
self.addEventListener('push',event=>{
  let id;
  try{id=event.data?.json()?.id;}catch{return;}
  if(typeof id!=='string'||!noticeIds.test(id))return;
  event.waitUntil(Promise.all([
    self.registration.showNotification('NoName LIVE STATS',{
      body:'Открой приложение, чтобы посмотреть новое уведомление.',
      icon:new URL('./icons/icon-192.png',self.registration.scope).href,
      badge:new URL('./icons/notification-badge.png',self.registration.scope).href,
      tag:'noname-'+id,data:{id},
    }),
    self.clients.matchAll({type:'window',includeUncontrolled:false})
      .then(clients=>clients.forEach(client=>client.postMessage({type:'CLUB_NOTICE',id}))),
  ]));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const id=event.notification.data?.id;
  if(typeof id!=='string'||!noticeIds.test(id))return;
  const target=new URL(self.registration.scope);
  target.searchParams.set('notice',id);
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:false}).then(async clients=>{
    const client=clients.find(window=>window.url.startsWith(self.registration.scope));
    if(!client)return self.clients.openWindow(target.href);
    await client.focus();
    client.postMessage({type:'CLUB_NOTICE',open:true,id});
  }));
});
