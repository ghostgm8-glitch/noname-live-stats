(function (global) {
  'use strict';
  const storage='noname.club.webPush';
  const promptKey='noname.club.webPushPrompt';
  const deviceKey='noname.club.deviceProof';
  const supported=()=>('PushManager' in window)&&('Notification' in window)&&('serviceWorker' in navigator);
  const decode=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0));
  const installed=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  const onIOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const optedIn=()=>localStorage.getItem(storage)==='on';
  const identity=()=>{
    const saved=localStorage.getItem(deviceKey);
    if(saved)return JSON.parse(saved);
    const device={installation:crypto.randomUUID(),proof:crypto.randomUUID()};
    localStorage.setItem(deviceKey,JSON.stringify(device));
    return device;
  };
  async function registration() {
    const value=await navigator.serviceWorker.getRegistration();
    if(!value?.active)throw new Error('Для уведомлений дождись загрузки приложения и попробуй снова.');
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
      let existing=await reg.pushManager.getSubscription();
      if(existing&&!optedIn()){
        await existing.unsubscribe();
        if(await reg.pushManager.getSubscription())throw new Error('Не удалось отключить предыдущую подписку. Повтори попытку.');
        existing=null;
      }
      const sub=existing||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decode(publicKey)});
      const result=await request('push_register',{...identity(),subscription:sub.toJSON()});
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
    const sync=()=>{
      const active=optedIn()&&Notification.permission==='granted';
      enable.hidden=active||Notification.permission==='denied';
      disable.hidden=!active;later.hidden=active||Notification.permission==='denied';
      label.textContent=active?'Системные уведомления включены на этом устройстве.':
        Notification.permission==='denied'?'Уведомления запрещены. Разреши их в настройках браузера для сайта NoName.':
        'Включи уведомления, чтобы получать результаты матчей, личную статистику, достижения и новые видео.';
    };
    enable.addEventListener('click',async()=>{
      enable.disabled=true;
      try{
        const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
        if(permission==='granted')await subscribe(request,config.public_key);
        sync();
      }catch(error){label.textContent=error.message||'Не удалось включить уведомления.';}
      finally{enable.disabled=false;}
    });
    disable.addEventListener('click',async()=>{await disconnect(request);sync();});
    later.addEventListener('click',()=>{
      localStorage.setItem(promptKey,'later');
      controls.hidden=true;
      label.textContent='Уведомления можно включить позже в настройках.';
    });
    controls.append(enable,disable,later);root.append(controls);sync();
  }
  function offer(root,request) {
    if(localStorage.getItem(promptKey)||optedIn()||!supported()||Notification.permission==='denied')return;
    return settings(root,request,true);
  }
  let lastCheck=0;
  async function reconcile(request) {
    if(!supported()||Date.now()-lastCheck<30000||!optedIn())return;
    lastCheck=Date.now();
    if(Notification.permission!=='granted'){await disconnect(request);return;}
    const config=await request('push_config');
    if(config.public_key&&optedIn())await subscribe(request,config.public_key,true);
    else await disconnect(request);
  }
  global.NoNameClubWebPush={settings,disconnect,reconcile,offer};
})(globalThis);
