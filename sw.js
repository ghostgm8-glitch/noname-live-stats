const RELEASE = '3.3.13';
const CACHE_PREFIX = 'noname-public-shell-';
const SHELL = './index.html';
const INTEGRITY = {"./index.html":"d63e11299ad4f443500ee90ebc3e15ecce25dccebd4a30ac4f5cf881b08ce5da","./npr-engine.js?v=3.3.13":"f67c9b4fb2f5c06258215a2738ce35096fb91790674967f9c2841887decface6","./npr-ui.js?v=3.3.13":"46c8ab94e3597074a80d9bc3dad32f1c2772157a6318128bd34d77884486c3e3","./npr.css?v=3.3.13":"ceae960a098d5481e6e2ce6824ca7b5356aa8e78e69f2736a7c98d5ffde5692c","./home-ui.js?v=3.3.13":"97ca18829169b20fcb30a9c717faf661b7eab0bb893fd2cb5d0093464b7bb875","./premium-ui.js?v=3.3.13":"70ae7adfe19567c44b343c2d20828e93dedb01f42ca267a4a1004154d47aabfc","./highlights-ui.js?v=3.3.13":"c7e627eef217adafa90d1048e8126a529d02006b4221a785ac15e6106dc729c1","./highlights.css?v=3.3.13":"fe1f37f4a5ce35ffee99f0a9d3bf6e18deca8e73b600a624d38261b2347ffb3d","./club-account.js?v=3.3.13":"84c32da99f3daa3f0e0a878bdff9381e6b5541cc33de110c762727ac421448c3","./club-account.css?v=3.3.13":"e262d0c05a0c01ea8eb8226da596103ea0d8629c8ef45346087e76b0ac2e8180","./club-web-push.js?v=3.3.13":"5d25235f047975469374ae5f15311ed3ef5d579d326088c75dab6363d99d6ce3","./pwa-install.js?v=3.3.13":"5dc6cd4172d5972b3feafca4424fd01401f352044fda80002767ec96cdddf204","./mobile.css?v=3.3.13":"6fdc8ff9cf74ad81800d49b0ef8cfdb8411973b5ce3d8f841773f33475697f0c","./personal-center.js?v=3.3.13":"5cf4e57be13b2c903c3aaba8e467f83980e17523ea3e6a23eded39e8139f4458","./personal-center.css?v=3.3.13":"6343ee364a4cfa66061d40829939b4698c2dc76906f8d39c9b961e9d5d8c3e4c","./releases.json?v=3.3.13":"e54d0998b2f526c141541d0e507fb50980c9bc17e6a65955fc89eac3e00f87f6","./manifest.webmanifest?v=3.3.13":"9d1949aa1094e9b42fbca25bd418f541db52946a258bece37c25cd449c4f4cd6","./icons/icon-192.png?v=3.3.13":"0e4f4924dec7042caa0e40f032b7c48fa2b0207bbb8d127e70b79e0a55eec6c0","./icons/icon-512.png?v=3.3.13":"78b569bcdc04dcc21737010f1b354fcc7b5b3ee3daf254b1228cdc5f355c229b","./icons/icon-512-maskable.png?v=3.3.13":"a3ae3d31b4db8593a71807b2aa59dd16dd7ab8a748b0af7dc3ec8928be0a715c","./icons/apple-touch-icon.png?v=3.3.13":"fb0b6f1405435f6fefb7ccba1fa83a075a2ea209fbc525961c797a9e217756a2","./icons/favicon.png?v=3.3.13":"3aa018cc4fb48fdd89e6540246b6462224117183a57f309c2b03811122cc8ba7"};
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
  // Only immutable public SFL thumbnails. Never intercept private or signed media.
  const relative=url.pathname.slice(scope.pathname.length);
  if(request.destination==='image'&&!url.search&&url.pathname.startsWith(scope.pathname)&&
     /^public-sfl\/(?:team\/\d+\/logo|player\/\d+\/photo)\/[a-f0-9]{8,}(?:_\d+x\d+)?\.(?:jpg|jpeg|png|webp)$/.test(relative)){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE_NAME);
      const cached=await cache.match(request);
      if(cached)return cached;
      const response=await fetch(url,{credentials:'omit',redirect:'error'});
      if(response.ok&&/^image\/(jpeg|png|webp)\b/i.test(response.headers.get('Content-Type')||'')){
        try{await cache.put(request,response.clone());}catch{}
      }
      return response;
    })());
    return;
  }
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
