const RELEASE = '3.9.0';
const CACHE_PREFIX = 'noname-public-shell-';
const SHELL = './index.html';
const INTEGRITY = {"./index.html":"a84cfa0b00a0d4fbf8c2ca36dd4517e85ec68fb8e3afcf921a00af7d948639e6","./hall.js?v=3.9.0":"4743ad89f4027f18116a03ad3b6d830b1403ad4f4612e4577522ba67131936f8","./award.css?v=3.9.0&r=vote-entry-1":"ef3f4426c08bab2c7dbf89b4a1147e3ab5544d70502993023ec40ba0ac44d4f6","./award.js?v=3.9.0&r=vote-entry-1":"2a720f8587d637702ad681fb121236b8d64a26ce3b47ec33e357e65ed822c652","./award-web.js?v=3.9.0&r=vote-entry-1":"fb86fa66ead2e60bbcbef28124802bdccef2a02378d12e1e9ca1eaa0fc4ab875","./npr-engine.js?v=3.9.0":"f67c9b4fb2f5c06258215a2738ce35096fb91790674967f9c2841887decface6","./npr-ui.js?v=3.9.0":"294c88e7aa3362fe7533299a8cee9e9968829cafd4ad28ade8e42ca17ecd942f","./archive.js?v=3.9.0":"6f2cb5e077179ab764e3f8e433bfd36d24ab4743bcd37d17aad6c8df552abe8f","./npr.css?v=3.9.0":"c2bfb385893a0f0447ed8825a2e84ac865075a18adcd64d55665e50f0620c8da","./home-ui.js?v=3.9.0":"97ca18829169b20fcb30a9c717faf661b7eab0bb893fd2cb5d0093464b7bb875","./premium-ui.js?v=3.9.0":"ec247fd326ee4cad4f734fd5902733ba07f5ee1897d60444a4c366d647d4047d","./highlights-ui.js?v=3.9.0":"1a1c1ed2ea25653647a89693d8730e4badea8ac68fa96852e870016dfb8afbc9","./highlights.css?v=3.9.0":"fe1f37f4a5ce35ffee99f0a9d3bf6e18deca8e73b600a624d38261b2347ffb3d","./club-account.js?v=3.9.0":"80f473cabbd01c5366bd2882946e429ab809d8d1e50a3f19d63fd24a6f99d78e","./club-account.css?v=3.9.0":"7a7ffb2a97446ab6f719d6193a1384051e50d9fdf9bdc1ab922ca0107de4cb8a","./club-web-push.js?v=3.9.0":"ef8eabdedea17f97fb117d225ca32bc2ad53606d18afa5d1cd7b3d789ccde032","./pwa-install.js?v=3.9.0":"f28ddc726a04b178c2217577754556415200e99d159f9a3bc1c066060e2e2246","./mobile.css?v=3.9.0":"52e72df1d82cbac546b562375cee5d908d18fc9cd8325620b780a80c057ff63d","./network.js?v=3.9.0":"af305254cf975c34e0dab7a03c6e8e47420e817d1d88f23aa1a39375e689d68a","./personal-center.js?v=3.9.0":"2a4670b439401a576c85eac970ab37ab3247ac0b6fbca341a85e288f07894248","./personal-center.css?v=3.9.0":"d4bb7c7f2f5a91cb19d66b07ec40ee75d3d71aaf03b8801aa4bf44414e38cd4c","./releases.json?v=3.9.0":"a1deb369beb2879aa47d82648f7f07f2578c23ee6431a35c71431bcd826b1972","./manifest.webmanifest?v=3.9.0":"3fa77bb16e9b507906ae4cfea25c58fa590e38122301d33f3c8315b3d8ea27a5","./icons/icon-192.png?v=3.9.0":"0e4f4924dec7042caa0e40f032b7c48fa2b0207bbb8d127e70b79e0a55eec6c0","./icons/icon-512.png?v=3.9.0":"78b569bcdc04dcc21737010f1b354fcc7b5b3ee3daf254b1228cdc5f355c229b","./icons/icon-512-maskable.png?v=3.9.0":"a3ae3d31b4db8593a71807b2aa59dd16dd7ab8a748b0af7dc3ec8928be0a715c","./icons/apple-touch-icon.png?v=3.9.0":"fb0b6f1405435f6fefb7ccba1fa83a075a2ea209fbc525961c797a9e217756a2","./icons/favicon.png?v=3.9.0":"3aa018cc4fb48fdd89e6540246b6462224117183a57f309c2b03811122cc8ba7"};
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
