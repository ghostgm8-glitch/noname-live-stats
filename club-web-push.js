(function (global) {
  'use strict';
  const storage='noname.club.webPush';
  const promptKey='noname.club.webPushPrompt';
  const deviceKey='noname.club.deviceProof';
  const noticeTag=/^noname-([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
  const supported=()=>('PushManager' in window)&&('Notification' in window)&&('serviceWorker' in navigator);
  const decode=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0));
  const installed=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  const onIOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const optedIn=()=>localStorage.getItem(storage)==='on';
  function browserTimeout(operation,message,milliseconds=15000){
    let timer;
    const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),milliseconds);});
    return Promise.race([operation,deadline]).finally(()=>clearTimeout(timer));
  }
  const identity=()=>{
    const saved=localStorage.getItem(deviceKey);
    if(saved)return JSON.parse(saved);
    const device={installation:crypto.randomUUID(),proof:crypto.randomUUID()};
    localStorage.setItem(deviceKey,JSON.stringify(device));
    return device;
  };
  async function registration() {
    const loading='Для уведомлений дождись загрузки приложения и попробуй снова.';
    const value=await browserTimeout(navigator.serviceWorker.getRegistration(),loading);
    if(!value?.active)throw new Error(loading);
    return value;
  }
  async function setWorkerState(worker,enabled){
    if(!worker)return false;
    return new Promise(resolve=>{
      const channel=new MessageChannel();
      const finish=value=>{clearTimeout(timer);channel.port1.close();resolve(value);};
      const timer=setTimeout(()=>finish(false),2500);
      channel.port1.onmessage=event=>finish(event.data===true);
      worker.postMessage({type:'SET_CLUB_PUSH',enabled},[channel.port2]);
    });
  }
  let pendingDevice=Promise.resolve();
  let deviceRevision=0;
  function deviceWrite(operation){
    if(navigator.locks)return navigator.locks.request('noname-club-push',operation);
    const pending=pendingDevice.then(operation);
    pendingDevice=pending.catch(()=>{});
    return pending;
  }
  async function subscribe(request,publicKey,automatic=false) {
    const revision=deviceRevision;
    return deviceWrite(async()=>{
      if(revision!==deviceRevision||Notification.permission!=='granted'||(automatic&&!optedIn()))return false;
      const reg=await registration();
      const failed='Браузер не завершил подключение уведомлений. Проверь интернет и повтори попытку.';
      const currentSubscription=()=>browserTimeout(reg.pushManager.getSubscription(),failed);
      let existing=await currentSubscription();
      if(existing&&(!optedIn()||(existing.expirationTime&&existing.expirationTime<=Date.now()))){
        const removalFailed='Не удалось отключить предыдущую подписку. Повтори попытку.';
        await browserTimeout(existing.unsubscribe(),removalFailed);
        if(await currentSubscription())throw new Error(removalFailed);
        existing=null;
      }
      const sub=existing||await browserTimeout(
        reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decode(publicKey)}),failed);
      const result=await request('push_register',{...identity(),subscription:{...sub.toJSON(),explicit:!automatic,label:deviceLabel()}});
      if(result.ok===false&&automatic){
        localStorage.removeItem(storage);
        await setWorkerState(reg.active,false);
        return false;
      }
      if(!result.ok)throw new Error('Подписка не подтверждена.');
      if(revision!==deviceRevision)return false;
      if(!await setWorkerState(reg.active,true))throw new Error('Открой обновлённую версию сайта и повтори настройку уведомлений.');
      if(revision!==deviceRevision)return false;
      localStorage.setItem(storage,'on');
      return true;
    });
  }
  async function disconnect(request) {
    if(!supported())return;
    deviceRevision++;
    localStorage.removeItem(storage);
    return deviceWrite(async()=>{
      localStorage.removeItem(storage);
      const reg=await navigator.serviceWorker.getRegistration();
      const sub=await reg?.pushManager.getSubscription();
      await Promise.allSettled([setWorkerState(reg?.active,false),request?.('push_unregister',identity()),sub?.unsubscribe()]);
    });
  }
  async function settings(root,request,offered=false) {
    const label=document.createElement('p');
    root.append(label);
    if(!supported()||(onIOS()&&!installed())){
      label.textContent=onIOS()?'В Safari добавь приложение на экран «Домой» и открой его со значка. После этого можно включить уведомления.'
        :'Этот браузер не поддерживает системные уведомления NoName. Центр уведомлений доступен.';
      return;
    }
    const config=await request('push_config');
    if(!config.public_key){
      if(offered)label.remove();
      else label.textContent='Системные уведомления Web пока недоступны.';
      return;
    }
    const controls=document.createElement('div');controls.className='club-links';
    const enable=document.createElement('button');enable.type='button';enable.textContent='Включить уведомления';
    const disable=document.createElement('button');disable.type='button';disable.textContent='Отключить на этом устройстве';
    const later=document.createElement('button');later.type='button';later.textContent='Позже';
    const sync=async()=>{
      const permission=Notification.permission;
      const current=await navigator.serviceWorker.getRegistration().then(reg=>reg?.pushManager.getSubscription()).catch(()=>null);
      const active=Boolean(current&&optedIn()&&permission==='granted');
      enable.hidden=active||permission==='denied';
      disable.hidden=!active;later.hidden=active||permission==='denied';
      label.textContent=active?'Системные уведомления включены на этом устройстве.':
        permission==='denied'?'Уведомления запрещены. Разреши их в настройках браузера для сайта NoName.':
        permission==='default'?'Браузер ещё не предоставил разрешение на уведомления.':
        'Системные уведомления выключены на этом устройстве.';
    };
    enable.addEventListener('click',async()=>{
      enable.disabled=true;
      try{
        let permission=Notification.permission;
        if(permission!=='granted'){
          label.textContent='Жду разрешения на уведомления в браузере…';
          permission=await browserTimeout(Notification.requestPermission(),
            'Браузер не подтвердил разрешение. Проверь настройки уведомлений сайта и повтори попытку.',25000);
        }
        if(permission==='granted'){
          label.textContent='Подключаю уведомления на этом устройстве…';
          await subscribe(request,config.public_key);
        }
        await sync();
      }catch(error){label.textContent=error.message||'Не удалось включить уведомления.';}
      finally{enable.disabled=false;}
    });
    disable.addEventListener('click',async()=>{await disconnect(request);await sync();});
    later.addEventListener('click',()=>{
      localStorage.setItem(promptKey,'later');
      controls.hidden=true;
      label.textContent='Уведомления можно включить позже в настройках.';
    });
    controls.append(enable,disable,later);root.append(controls);await sync();
  }
  function offer(root,request) {
    if(localStorage.getItem(promptKey)||optedIn()||!supported()||Notification.permission==='denied')return;
    return settings(root,request,true);
  }
  let lastCheck=0;
  async function reconcile(request,renew=false) {
    if(!supported()||(!renew&&Date.now()-lastCheck<30000)||!optedIn())return;
    lastCheck=Date.now();
    if(Notification.permission!=='granted'){await disconnect(request);return;}
    const config=await request('push_config');
    if(config.public_key&&optedIn())await subscribe(request,config.public_key,true);
  }
  async function dismissRead(request,confirmedId){
    if(!supported())return;
    const revision=deviceRevision;
    const reg=await navigator.serviceWorker.getRegistration();
    const notices=await reg?.getNotifications?.(confirmedId?{tag:'noname-'+confirmedId}:{})??[];
    await Promise.allSettled(notices.map(async notice=>{
      const id=noticeTag.exec(notice.tag)?.[1];
      if(!id||revision!==deviceRevision||(confirmedId&&confirmedId!==id))return;
      const read=confirmedId===id||
        (await request('notifications',{operation:'peek',id})).result?.some(item=>item.id===id&&item.read_at);
      if(read&&revision===deviceRevision)notice.close();
    }));
  }
  function deviceLabel(){
    const ua=navigator.userAgent;
    const platform=onIOS()?(/iPhone/.test(ua)?'iPhone':'iPad'):['Android','Windows','Linux'].find(x=>ua.includes(x))||(/Mac/.test(ua)?'macOS':'Web');
    const browser=installed()?'PWA':/SamsungBrowser/.test(ua)?'Samsung Internet':/Edg\//.test(ua)?'Edge':['Firefox','Chrome','Safari'].find(x=>ua.includes(x))||'Web';
    return platform+' · '+browser;
  }
  async function localStatus(){
    if(onIOS()&&!installed())return 'Добавь PWA на экран «Домой» и открой со значка';
    if(!supported())return 'Браузер не поддерживает уведомления';
    if(Notification.permission==='denied')return 'Заблокированы в настройках браузера';
    if(Notification.permission!=='granted')return 'Требуется разрешение';
    const reg=await registration(),sub=await reg.pushManager.getSubscription();
    if(!sub||!optedIn()||(sub.expirationTime&&sub.expirationTime<=Date.now()))return 'Не подключены';
    return '';
  }
  async function enable(request){
    if(Notification.permission!=='granted'&&await browserTimeout(Notification.requestPermission(),'Разрешение не получено',25000)!=='granted')return;
    const config=await request('push_config');
    if(!config.public_key)throw new Error('Временно недоступны');
    await subscribe(request,config.public_key);
  }
  global.NoNameClubWebPush={identity,enable,localStatus,supported,optedIn,settings,disconnect,reconcile,offer,dismissRead};
})(globalThis);
