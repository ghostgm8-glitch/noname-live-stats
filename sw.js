const RELEASE = '3.6.0';
const CACHE_PREFIX = 'noname-public-shell-';
const SHELL = './index.html';
const INTEGRITY = {"./index.html":"048493a1904ea7f3658e8ae009a250a4a737ce84f4755d46490d43eedb9b2f4c","./award.css?v=3.6.0":"3d3cd084d3810d1b2f40f633fccae4affc6f7806df173bdfa23981f07e5805e4","./award.js?v=3.6.0":"60917616941aa0119860c869579ae51189734722c23762db0f9bf955f59d0db0","./award-web.js?v=3.6.0":"19efba6bd7e560a8e9d04b67e3024fad24192924a5992ffe2c3bc21dffebc816","./npr-engine.js?v=3.6.0":"f67c9b4fb2f5c06258215a2738ce35096fb91790674967f9c2841887decface6","./npr-ui.js?v=3.6.0":"63e873ce1e5938e84366a9302eb553beaf7b1f0df2dcf1b8b7ca52815261c2a2","./archive.js?v=3.6.0":"6f2cb5e077179ab764e3f8e433bfd36d24ab4743bcd37d17aad6c8df552abe8f","./npr.css?v=3.6.0":"c2bfb385893a0f0447ed8825a2e84ac865075a18adcd64d55665e50f0620c8da","./home-ui.js?v=3.6.0":"97ca18829169b20fcb30a9c717faf661b7eab0bb893fd2cb5d0093464b7bb875","./premium-ui.js?v=3.6.0":"2aadf678d45a2cfa6f1c3928c470ad08bd7d4aefd4e28e67a668c78d1a4d643c","./highlights-ui.js?v=3.6.0":"1a1c1ed2ea25653647a89693d8730e4badea8ac68fa96852e870016dfb8afbc9","./highlights.css?v=3.6.0":"fe1f37f4a5ce35ffee99f0a9d3bf6e18deca8e73b600a624d38261b2347ffb3d","./club-account.js?v=3.6.0":"30d712741792baf219ac746cc414ad6582c5352e5ce40418901b1b21fbc5dd60","./club-account.css?v=3.6.0":"2c20e3cad31e171c283183eda0d2ee98a46382c563d9f440f94f8d0f93dc4c0f","./club-web-push.js?v=3.6.0":"ef8eabdedea17f97fb117d225ca32bc2ad53606d18afa5d1cd7b3d789ccde032","./pwa-install.js?v=3.6.0":"f28ddc726a04b178c2217577754556415200e99d159f9a3bc1c066060e2e2246","./mobile.css?v=3.6.0":"c7fe61450a11cfd10c6986bc3d0efeea68d2936a02ce6edfb6d35e0ffe8e1c6b","./network.js?v=3.6.0":"f75264d31a398a6344b91644779e99955f539dc60fa4e2bbf514cc774e44a00e","./personal-center.js?v=3.6.0":"ddbeaffac8ec95e1f4b2b6ba6ba7885d794f80cbb7174b61f3c99f04a085eb27","./personal-center.css?v=3.6.0":"a7046e02b577995d9b49d7cee4ae22360efd5c5323e82d070f321ed89dbc878d","./releases.json?v=3.6.0":"6e6ecffe8c895cee3f6bf1fcb3a92f9cd12ac41c758c30258b362f3e682e2ad7","./manifest.webmanifest?v=3.6.0":"c491c5b8ba0c526234959c33480a41d23c7687365876e643b0935a9cca619013","./icons/icon-192.png?v=3.6.0":"0e4f4924dec7042caa0e40f032b7c48fa2b0207bbb8d127e70b79e0a55eec6c0","./icons/icon-512.png?v=3.6.0":"78b569bcdc04dcc21737010f1b354fcc7b5b3ee3daf254b1228cdc5f355c229b","./icons/icon-512-maskable.png?v=3.6.0":"a3ae3d31b4db8593a71807b2aa59dd16dd7ab8a748b0af7dc3ec8928be0a715c","./icons/apple-touch-icon.png?v=3.6.0":"fb0b6f1405435f6fefb7ccba1fa83a075a2ea209fbc525961c797a9e217756a2","./icons/favicon.png?v=3.6.0":"3aa018cc4fb48fdd89e6540246b6462224117183a57f309c2b03811122cc8ba7"};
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
  // Network diagnostics must always use the live page outside the shell cache.
  if (/^(?:gateway-check|session-check|yc-session)\.(?:js|html)$/.test(relative)) return;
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
self.addEventListener('pushsubscriptionchange',event=>event.waitUntil((async()=>{
  await pushState(false);
  const clients=await self.clients.matchAll({type:'window'});
  clients.find(client=>client.visibilityState==='visible')?.postMessage({type:'CLUB_RENEW'});
})()));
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
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:false});
    const focused=windows.find(client=>client.focused&&client.visibilityState==='visible');
    // Keep userVisibleOnly delivery even when a client is focused.
    await self.registration.showNotification(typeof preview?.title==='string' && preview.title.length<=100 ? preview.title : 'NoName LIVE STATS',{
      body:typeof preview?.body==='string' && preview.body.length<=240 ? preview.body : 'Открой приложение, чтобы посмотреть новое уведомление.',
      icon:new URL('./icons/icon-192.png?v='+RELEASE,self.registration.scope).href,
      badge:new URL('./icons/notification-badge.png',self.registration.scope).href,
      tag:'noname-'+id,data:{id,binding},timestamp:Date.now(),
      ...(focused && preview?.title!=='Уведомления подключены'?{silent:true}:{}),
    });
    windows.forEach(client=>client.postMessage({type:'CLUB_NOTICE',id,foreground:client===focused}));
  })().catch(async()=>{
    const clients=await self.clients.matchAll({type:'window'});
    clients.forEach(client=>client.postMessage({type:'CLUB_PUSH_ERROR'}));
  }));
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
