(function () {
  'use strict';
  let installPrompt;
  let installHelp;
  let installButtons=[];
  let installing=false;
  let installed=false;
  const displayMode=window.matchMedia('(display-mode: standalone)');
  const standalone=()=>displayMode.matches||navigator.standalone===true;

  const onIOS=()=>/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  // Only request installation from the user's click, in the top-level page.
  const nativeInstall=()=>window.isSecureContext&&window.top===window&&typeof navigator.install==='function';
  const direct=()=>!!installPrompt||nativeInstall();
  const canInstall=()=>direct()||onIOS()||
    /(?:Chrome|Chromium|Edg|SamsungBrowser|YaBrowser)\//.test(navigator.userAgent)||
    /Android.*Firefox\//.test(navigator.userAgent);
  function syncInstallControls(){
    const hidden=installed||standalone();
    const label=direct()?'Установить приложение':'Как установить приложение';
    installButtons.forEach(button=>{
      button.classList.toggle('hidden',hidden||!canInstall());
      button.disabled=installing;
      button.setAttribute('aria-label',label);
      button.title=label;
      const caption=button.querySelector('.site-label, .pc-entry-text strong');
      if(caption)caption.textContent=label;
    });
    if(installHelp){
      if(hidden){installHelp.dialog.close();return;}
      // A late browser offer still needs a fresh user gesture.
      installHelp.action.classList.toggle('hidden',!installPrompt);
      installHelp.copy.hidden=!!installPrompt;
    }
  }

  window.addEventListener('beforeinstallprompt',event=>{
    if(typeof event.prompt!=='function')return;
    event.preventDefault();
    installPrompt=event;
    syncInstallControls();
  });
  window.addEventListener('appinstalled',()=>{
    installed=true;
    installPrompt=undefined;
    syncInstallControls();
  });

  function installHint(){
    const ua=navigator.userAgent;
    if(onIOS())return 'В Safari нажми «Поделиться» → «На экран Домой» → «Добавить».';
    if(/SamsungBrowser\//.test(ua))return 'Samsung Internet → Меню → «Добавить страницу в» → «Главный экран».';
    if(/; wv\)|Instagram|FBAN|FBAV/.test(ua))return 'Открой noname-stats.ru в Chrome и выбери «Установить приложение» в меню.';
    if(/Android/.test(ua))return 'Меню браузера → «Установить приложение» или «Добавить на главный экран».';
    return 'Нажми значок установки в адресной строке или выбери установку в меню браузера.';
  }
  function showInstallHelp(){
    if(installed||standalone()||installHelp?.dialog.open)return;
    const dialog=document.createElement('dialog');
    dialog.className='club-dialog install-help';
    const body=document.createElement('div');
    body.className='club-dialog-content';
    const title=document.createElement('h2');
    title.textContent='Установка NoName';
    title.id='pwaInstallHelpTitle';
    dialog.setAttribute('aria-labelledby',title.id);
    const copy=document.createElement('p');
    copy.textContent=installHint();
    const action=document.createElement('button');
    action.type='button';
    action.className='primary hidden';
    action.textContent='Установить приложение';
    action.addEventListener('click',install);
    const close=document.createElement('button');
    close.type='button';
    close.className='club-dialog-close';
    close.setAttribute('aria-label','Закрыть');
    close.innerHTML=NoNamePresentation.icon('close');
    close.addEventListener('click',()=>dialog.close());
    body.append(title,close,copy,action);
    dialog.append(body);
    document.body.append(dialog);
    installHelp={dialog,action,copy};
    dialog.addEventListener('close',()=>{
      if(installHelp?.dialog===dialog)installHelp=undefined;
      dialog.remove();
    },{once:true});
    dialog.showModal();
    syncInstallControls();
  }

  async function install(){
    if(installed||standalone()||installing)return;
    if(!direct()){showInstallHelp();return;}
    const offer=installPrompt;
    installPrompt=undefined;
    installHelp?.dialog.close();
    installing=true;
    syncInstallControls();
    try{
      if(offer){
        const result=await offer.prompt();
        const choice=result??await offer.userChoice;
        if(choice?.outcome==='accepted')installed=true;
      }else{
        await navigator.install();
        installed=true;
      }
    }catch(error){
      if(error?.name!=='AbortError')showInstallHelp();
    }finally{
      installing=false;
      syncInstallControls();
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    let updateRequested=false;
    installButtons=document.querySelectorAll('[data-pwa-install]');
    installButtons.forEach(button=>button.addEventListener('click',install));
    displayMode.addEventListener?.('change',syncInstallControls);
    navigator.serviceWorker?.addEventListener('controllerchange',syncInstallControls);
    syncInstallControls();
    const update=document.getElementById('pwaUpdateBtn');
    const check=document.getElementById('pwaMoreCheck');
    const apply=document.getElementById('pwaMoreApply');
    const status=document.getElementById('pwaMoreStatus');
    const notice=document.getElementById('pwaUpdateNotice');
    const statusText=text=>{if(status)status.textContent=text;};
    if(!('serviceWorker' in navigator)||!window.isSecureContext){
      check?.addEventListener('click',()=>statusText('В этом браузере обновите страницу вручную.'));
      return;
    }
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      if(updateRequested){updateRequested=false;location.reload();}
    });
    const registration=navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).catch(()=>null);
    void registration.then(worker=>{
      if(!worker)return;
      const sync=()=>{
        const waiting=!!worker.waiting&&!!navigator.serviceWorker.controller;
        update.classList.toggle('hidden',!waiting);
        apply?.classList.toggle('hidden',!waiting);
      };
      const track=()=>worker.installing?.addEventListener('statechange',()=>{
        // The waiting reference is updated after the worker's state changes.
        setTimeout(sync,0);
      });
      worker.addEventListener('updatefound',track);track();sync();

      const activate=()=>{
        const playing=[...document.querySelectorAll('video')].some(video=>!video.paused&&!video.ended);
        const editing=!!document.querySelector('form[data-dirty="true"]');
        if(playing||editing){
          const message='Сохрани форму или заверши просмотр, затем обнови приложение.';
          if(notice)notice.textContent=message;
          statusText(message);
          return;
        }
        if(!worker.waiting || updateRequested)return;
        updateRequested=true;
        statusText('Применяю обновление…');
        worker.waiting.postMessage({type:'SKIP_WAITING'});
      };
      update.addEventListener('click',activate);
      apply?.addEventListener('click',activate);
    });

    check?.addEventListener('click',async()=>{
      if(check.disabled)return;
      check.disabled=true;
      statusText('Проверяю обновления…');
      try{
        const worker=await registration;
        if(!worker||!navigator.onLine)throw new Error();
        if(!worker.waiting)await worker.update();
        const incoming=worker.installing;
        if(incoming)await new Promise((resolve,reject)=>{
          const finish=()=>{
            if(!['installed','activating','activated','redundant'].includes(incoming.state))return;
            cleanup();
            if(incoming.state==='redundant')reject(new Error());else resolve();
          };
          const cleanup=()=>{clearTimeout(timer);incoming.removeEventListener('statechange',finish);};
          const timer=setTimeout(()=>{cleanup();reject(new Error());},12000);
          incoming.addEventListener('statechange',finish);
          finish();
        });
        if(worker.waiting&&navigator.serviceWorker.controller){
          apply?.classList.remove('hidden');
          statusText('Обновление подготовлено. Нажми «Обновить приложение».');
        }else statusText('Установлена актуальная версия.');
      }catch{statusText('Не удалось проверить обновления. Попробуй ещё раз.');}
      finally{check.disabled=false;}
    });
  });
})();
