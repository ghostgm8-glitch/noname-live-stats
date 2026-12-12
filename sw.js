const RELEASE = '3.4.0-rc.1';
const CACHE_PREFIX = 'noname-public-shell-';
const SHELL = './index.html';
const INTEGRITY = {"./index.html":"eaaacbf13b35d96e1b9328e5a1f97c6bfd1beca2cf1ae3389bab718f5fc7d998","./network.js?v=3.4.0-rc.1":"0f2d911d80d11bd43d5922226f290e7c250c86a18f1a32daa4af20739896d491","./public-cache.js?v=3.4.0-rc.1":"fa001bac13691879bc8819f13b5c9e915a88a495ff93b34def6272d6f939f036","./npr-engine.js?v=3.4.0-rc.1":"f67c9b4fb2f5c06258215a2738ce35096fb91790674967f9c2841887decface6","./npr-ui.js?v=3.4.0-rc.1":"e91098e5defbb0ff90b32a8cd055091d78dabc0d7c7a7ac97938751ec7d0c33a","./npr.css?v=3.4.0-rc.1":"ceae960a098d5481e6e2ce6824ca7b5356aa8e78e69f2736a7c98d5ffde5692c","./home-ui.js?v=3.4.0-rc.1":"443794364ba2f8bb1689b24c7fd35e5f314c2b9a63c447019992657e406957b1","./premium-ui.js?v=3.4.0-rc.1":"cf39ab8d708bbe57fd87fab5174819066509c954ba1deddb1f6495f14b1dd693","./highlights-ui.js?v=3.4.0-rc.1":"f29a4b0ab244fc9e6f9472f250050f7cc68194012fd3d16dc2e53e5c234f72b7","./highlights.css?v=3.4.0-rc.1":"8f7a0617317a6c51ca5683b56d9321c3753af5c671cff9c0ca05b99bc46c066c","./club-account.js?v=3.4.0-rc.1":"eecc328f8ceb0ab9450b390d7fe0812ffdf070d6b3e17da3def026dd2c311309","./club-account.css?v=3.4.0-rc.1":"e262d0c05a0c01ea8eb8226da596103ea0d8629c8ef45346087e76b0ac2e8180","./club-web-push.js?v=3.4.0-rc.1":"5d25235f047975469374ae5f15311ed3ef5d579d326088c75dab6363d99d6ce3","./pwa-install.js?v=3.4.0-rc.1":"5dc6cd4172d5972b3feafca4424fd01401f352044fda80002767ec96cdddf204","./mobile.css?v=3.4.0-rc.1":"d8d4cb28c8d4ebad311ce1255b54a181cdb4934d22b4a2b6a1a70581f4acc6c4","./personal-center.js?v=3.4.0-rc.1":"a82a0faf9d8f4bfbce38bd4b04decb37b22dcf3a06a36b0dc125756500e59b1d","./personal-center.css?v=3.4.0-rc.1":"6343ee364a4cfa66061d40829939b4698c2dc76906f8d39c9b961e9d5d8c3e4c","./releases.json?v=3.4.0-rc.1":"557578c181c721e7b4873bf39847deca70f55e4b15004f79f7ac745d3a985b61","./manifest.webmanifest?v=3.4.0-rc.1":"5a32aeac177c04992169b4d78b55fc95a8295a3631cb53cf0e1a7b26e298babd","./icons/icon-192.png?v=3.4.0-rc.1":"0e4f4924dec7042caa0e40f032b7c48fa2b0207bbb8d127e70b79e0a55eec6c0","./icons/icon-512.png?v=3.4.0-rc.1":"78b569bcdc04dcc21737010f1b354fcc7b5b3ee3daf254b1228cdc5f355c229b","./icons/icon-512-maskable.png?v=3.4.0-rc.1":"a3ae3d31b4db8593a71807b2aa59dd16dd7ab8a748b0af7dc3ec8928be0a715c","./icons/apple-touch-icon.png?v=3.4.0-rc.1":"fb0b6f1405435f6fefb7ccba1fa83a075a2ea209fbc525961c797a9e217756a2","./icons/favicon.png?v=3.4.0-rc.1":"3aa018cc4fb48fdd89e6540246b6462224117183a57f309c2b03811122cc8ba7"};
const STATIC = ['./icons/noname-mark.png', './icons/notification-badge.png'];
const CACHE_NAME = CACHE_PREFIX + RELEASE + '-' + INTEGRITY[SHELL].slice(0, 12);
const urls = new Map([...Object.keys(INTEGRITY), ...STATIC].map(path => [new URL(path, self.registration.scope).href, path]));

async function installShell() {
  const entries = await Promise.all([...Object.keys(INTEGRITY), ...STATIC].map(async path => {
    const url = new URL(path, self.registration.scope).href;
    const response = await fetch(url, { cache: 'reload' });
    if (!response.ok || response.redirected) throw new Error('Shell unavailable: ' + path);
    const content = await response.arrayBuffer();
    if (INTEGRITY[path]) {
      const digest = await crypto.subtle.digest('SHA-256', content);
      const fingerprint = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
      if (fingerprint !== INTEGRITY[path]) throw new Error('Unexpected shell version: ' + path);
    }
    return [url, new Response(content, { headers: { 'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream' } })];
  }));
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(entries.map(([url, response]) => cache.put(url, response)));
}

self.addEventListener('install', event => event.waitUntil(installShell()));

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
  if(event.data?.type==='SET_CLUB_PUSH'&&typeof event.data.enabled==='boolean'&&event.ports[0]){
    event.waitUntil((async()=>{
      await pushState(event.data.enabled);
      if(!event.data.enabled){
        const notices=await self.registration.getNotifications();
        notices.filter(notice=>notice.tag.startsWith('noname-')).forEach(notice=>notice.close());
      }
      event.ports[0].postMessage(true);
    })().catch(()=>event.ports[0].postMessage(false)));
  }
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
self.addEventListener('pushsubscriptionchange',event=>event.waitUntil(pushState(false)));
async function pushState(next){
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('noname-club-notifications',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('device');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('device',next===undefined?'readonly':'readwrite');
      const state=tx.objectStore('device');
      const request=next===undefined?state.get('enabled'):state.put(next,'enabled');
      tx.oncomplete=()=>resolve(request.result===true);
      tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close();}
}
async function currentPushBinding(binding){
  if(typeof binding!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(binding)||!await pushState())return false;
  const subscription=await self.registration.pushManager.getSubscription();
  if(!subscription)return false;
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(new URL(subscription.endpoint).href)));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')===binding;
}
self.addEventListener('push',event=>{
  let id,binding,preview;
  try{({id,binding,preview}=event.data?.json()??{});}catch{return;}
  if(typeof id!=='string'||!noticeIds.test(id))return;
  event.waitUntil((async()=>{
    if(!await currentPushBinding(binding))return;
    await Promise.all([
    self.registration.showNotification(typeof preview?.title==='string' && preview.title.length<=100 ? preview.title : 'NoName LIVE STATS',{
      body:typeof preview?.body==='string' && preview.body.length<=240 ? preview.body : 'Открой приложение, чтобы посмотреть новое уведомление.',
      icon:new URL('./icons/icon-192.png?v='+RELEASE,self.registration.scope).href,
      badge:new URL('./icons/notification-badge.png',self.registration.scope).href,
      tag:'noname-'+id,data:{id,binding},
    }),
    self.clients.matchAll({type:'window',includeUncontrolled:false})
      .then(clients=>clients.forEach(client=>client.postMessage({type:'CLUB_NOTICE',id}))),
    ]);
  })().catch(()=>{}));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const {id,binding}=event.notification.data??{};
  if(typeof id!=='string'||!noticeIds.test(id))return;
  const target=new URL(self.registration.scope);
  target.searchParams.set('notice',id);
  event.waitUntil((async()=>{
    if(!await currentPushBinding(binding))return;
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:false});
    const client=clients.find(window=>window.url.startsWith(self.registration.scope));
    if(!client)return self.clients.openWindow(target.href);
    await client.focus();
    client.postMessage({type:'CLUB_NOTICE',open:true,id});
  })().catch(()=>{}));
});
