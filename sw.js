const RELEASE = '3.1.6-video.1';
const CACHE_PREFIX = 'noname-public-shell-';
const SHELL = './index.html';
const INTEGRITY = {"./index.html":"a9b283f6c03403df8bc5067eb099f4e9a04be4317257ef7f5d8d356ec47bff3d","./npr-engine.js?v=3.1.6-video.1":"4006b8abc71671e04b6cf2701396ab6d612a2dc04be759c402226beec63bf887","./npr-ui.js?v=3.1.6-video.1":"5031c05115e8d0a29eed2456af9bc456f326900a9b264e41cde6631f7b4d3ccf","./npr.css?v=3.1.6-video.1":"7461aec473a6589c2ee9e43fdd1daad016891549edd4682a5ee1a5ee8ad62d0b","./home-ui.js?v=3.1.6-video.1":"efb4260aeaf691d39803a66ab479ef74a90e4a3e6eca9b6fa53e4ebbf0224e81","./premium-ui.js?v=3.1.6-video.1":"c6684c795d7ec843d22ffbbb66c46bfa2841da43f1f18ede7bc1f83209fb5403","./highlights-ui.js?v=3.1.6-video.1":"64fc40e6a4c215d65c94204ab32a10faa853ca45d694a869cfbb3cbf5bd340f5","./highlights.css?v=3.1.6-video.1":"ee27e4d7dd03e783beb5ad6fee64ba1a64129add1be5eb0f5eb690758cf20405","./club-account.js?v=3.1.6-video.1":"0d6f0e4411fca65c957be3a4c63e3f2715ed5620ee535976fedece5377e3a5b4","./club-account.css?v=3.1.6-video.1":"12531a3ee9b44eab46c04dbfd6b92122459bb456ec8305e99cf5d4892ffca571","./club-web-push.js?v=3.1.6-video.1":"7d548032214ca011f908269741c0d49ac25fcfdcf96eb59b204006490af30bd3","./pwa-install.js?v=3.1.6-video.1":"46248572bab70c4cc5ae7b43127b5789f742deec6625fd7b8b00b5615e9b231d","./mobile.css?v=3.1.6-video.1":"a4f14e5c58d0cd3a36623fbfcd995854a4b329903a9d4e9b3a3b36e57972ad94","./manifest.webmanifest?v=3.1.6-video.1":"2697c373047f68abf2560a4e352d3da80aa75d346145ffe75044c6bfc842cf2c","./icons/icon-192.png?v=3.1.6-video.1":"0e4f4924dec7042caa0e40f032b7c48fa2b0207bbb8d127e70b79e0a55eec6c0","./icons/icon-512.png?v=3.1.6-video.1":"78b569bcdc04dcc21737010f1b354fcc7b5b3ee3daf254b1228cdc5f355c229b","./icons/icon-512-maskable.png?v=3.1.6-video.1":"a3ae3d31b4db8593a71807b2aa59dd16dd7ab8a748b0af7dc3ec8928be0a715c","./icons/apple-touch-icon.png?v=3.1.6-video.1":"fb0b6f1405435f6fefb7ccba1fa83a075a2ea209fbc525961c797a9e217756a2","./icons/favicon.png?v=3.1.6-video.1":"3aa018cc4fb48fdd89e6540246b6462224117183a57f309c2b03811122cc8ba7"};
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
